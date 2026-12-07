import { NEW_ISSUE_URL, SECURITY_URL } from './site-links.js';
import { SitePage } from './SitePage.js';

/**
 * 「お問い合わせ」（#738）。窓口は GitHub の Issues（メールアドレスは載せない）。本文は設計 §3.4。
 * 非公開の報告窓口は準備中（private vulnerability reporting が無効）なので、そう書く。
 */
export function ContactPage() {
  return (
    <SitePage id="contact">
      <section className="ui-stack">
        <h2>ほしいもの・困りごと・質問</h2>
        <p>
          GitHub の Issues で聞いています。ほしいものと困りごとには、書く欄を用意しています。GitHub のアカウントが要ります。
        </p>
        <p>
          <a className="ui-button ui-button--secondary" href={NEW_ISSUE_URL}>
            Issues を開く
          </a>
        </p>
        <p>
          Issues はだれでも見られます。ルームのコード・合言葉・名前など、人に見られて困ることは書かないでください。
        </p>
      </section>

      <section className="ui-stack">
        <h2>セキュリティの問題に気づいたとき</h2>
        <p>
          Issues には書かないでください。SECURITY.md に、知らせ方を書いています。人に見られずに知らせる道は、いま用意しているところです。
        </p>
        <p>
          <a className="ui-button ui-button--secondary" href={SECURITY_URL}>
            SECURITY.md を読む
          </a>
        </p>
      </section>

      <section className="ui-stack">
        <h2>時間がかかることがあります</h2>
        <p>個人が空いた時間で動かしているため、時間がかかることがあります。</p>
      </section>
    </SitePage>
  );
}
