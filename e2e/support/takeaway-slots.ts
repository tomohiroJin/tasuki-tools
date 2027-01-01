/**
 * 持ち帰り箱の枠（道具と枠の綴りの組）を、画面のソースから読む（#956）。
 * 箱の節の上限（`MAX_TAKEAWAY_SECTIONS`）が、全部の枠より小さくならないかを比べるための一覧。
 * **読めない書き方は投げる**（数え落とすと、比べても緑になる）。
 * 見るのは各アプリの `src` に部品の名前で書かれた所だけ（`takeaway.put` の直接の呼び出しと、`packages/` で包んだ部品は見ない）。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BUTTON = 'TakeawayPutButton';

const parse = (file: string): ts.SourceFile =>
  ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);

function nodesOf(root: ts.Node): ts.Node[] {
  const found: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

const unreadable = (file: string, what: string): Error =>
  new Error(`持ち帰りの枠を読めません（${path.relative(ROOT, file)}）: ${what}`);

/** checkin の枠は、やり方の側（`METHODS` の `side`）ごと。側が字で書かれていなければ投げる */
function checkinSides(): string[] {
  const file = path.join(ROOT, 'packages/checkin-core/src/methods.ts');
  const methods = nodesOf(parse(file)).find(
    (node): node is ts.VariableDeclaration => ts.isVariableDeclaration(node) && node.name.getText() === 'METHODS',
  )?.initializer;
  if (!methods || !ts.isObjectLiteralExpression(methods)) throw unreadable(file, 'METHODS');
  const sides = methods.properties.map((method) => {
    if (ts.isPropertyAssignment(method) && ts.isObjectLiteralExpression(method.initializer)) {
      const side = method.initializer.properties.find((p) => p.name?.getText() === 'side');
      if (side && ts.isPropertyAssignment(side) && ts.isStringLiteral(side.initializer)) return side.initializer.text;
    }
    throw unreadable(file, method.getText());
  });
  return [...new Set(sides)];
}

/** 名前の指す文字列。同じファイルの最上位の定数か、相対で import した先の定数だけを読む */
function constantOf(source: ts.SourceFile, name: string): string {
  // 同じ名前の宣言がほかにもあれば、どれを指すか字では決められない
  const declarations = nodesOf(source).filter(
    (node) => (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) && node.name.getText() === name,
  );
  const [only] = declarations;
  if (
    declarations.length === 1 &&
    only &&
    ts.isVariableDeclaration(only) &&
    ts.isSourceFile(only.parent.parent.parent) &&
    only.parent.flags & ts.NodeFlags.Const &&
    only.initializer &&
    ts.isStringLiteral(only.initializer)
  ) {
    return only.initializer.text;
  }
  for (const statement of source.statements) {
    if (declarations.length > 0 || !ts.isImportDeclaration(statement)) continue;
    const bindings = statement.importClause?.namedBindings;
    const element = bindings && ts.isNamedImports(bindings) ? bindings.elements.find((e) => e.name.text === name) : undefined;
    const specifier = (statement.moduleSpecifier as ts.StringLiteral).text;
    if (!element || !specifier.startsWith('.')) continue;
    const base = path.resolve(path.dirname(source.fileName), specifier);
    const file = [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find((f) => existsSync(f));
    if (file) return constantOf(parse(file), (element.propertyName ?? element.name).getText());
  }
  throw unreadable(source.fileName, name);
}

function slotsOf(element: ts.JsxOpeningLikeElement, app: string): string[] {
  const source = element.getSourceFile();
  const properties = element.attributes.properties;
  // まとめて渡す形（{...props}）は、slot を上書きできる
  if (properties.some(ts.isJsxSpreadAttribute)) throw unreadable(source.fileName, element.getText());
  const slot = properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === 'slot');
  const value = slot?.initializer;
  if (value && ts.isStringLiteral(value)) return [value.text];
  const expression = value && ts.isJsxExpression(value) ? value.expression : undefined;
  if (expression && ts.isStringLiteral(expression)) return [expression.text];
  if (expression && ts.isIdentifier(expression)) return [constantOf(source, expression.text)];
  if (app === 'checkin-web' && expression?.getText() === 'METHODS[method].side') return checkinSides();
  throw unreadable(source.fileName, element.getText());
}

/**
 * 箱の節の上限。パッケージの外は相対で取り込めない（依存の向きの監査）ので、宣言の行を字で読む（`tool-lists.ts` と同じ形）
 */
export function maxTakeawaySections(): number {
  const source = readFileSync(path.join(ROOT, 'packages/room-core/src/takeaway.ts'), 'utf8');
  const value = /^export const MAX_TAKEAWAY_SECTIONS = (\d+);$/m.exec(source)?.[1];
  if (value === undefined) throw new Error('持ち帰りの節の上限を読めません');
  return Number(value);
}

/** `道具/枠` の一覧（重なりは 1 つ） */
export function takeawaySlots(): string[] {
  const apps = path.join(ROOT, 'apps');
  const found = new Set<string>();
  for (const app of readdirSync(apps)) {
    const src = path.join(apps, app, 'src');
    if (!existsSync(src)) continue;
    for (const file of readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f))) {
      // 名前が字として無いファイルに、この部品は出てこない。全部を構文として読むと、CI では 5 秒を超えた
      if (!readFileSync(path.join(src, file), 'utf8').includes(BUTTON)) continue;
      for (const node of nodesOf(parse(path.join(src, file)))) {
        if (!ts.isIdentifier(node) || node.text !== BUTTON) continue;
        const { parent } = node;
        // そのままの名前の import と、閉じ札は数えない
        if ((ts.isImportSpecifier(parent) && !parent.propertyName) || ts.isJsxClosingElement(parent)) continue;
        if ((ts.isJsxSelfClosingElement(parent) || ts.isJsxOpeningElement(parent)) && parent.tagName === node) {
          for (const slot of slotsOf(parent, app)) found.add(`${app.replace(/-web$/, '')}/${slot}`);
          continue;
        }
        // 別名で使う・値として渡すと、枠を数えられない
        throw unreadable(path.join(src, file), parent.getText());
      }
    }
  }
  return [...found].sort();
}
