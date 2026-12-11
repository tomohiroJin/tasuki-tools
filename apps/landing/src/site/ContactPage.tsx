import { useState } from 'react';
import { useCopyText } from '@tasuki/invite-ui';
import { CONTACT_EMAIL } from './site-links.js';
import { SitePage } from './SitePage.js';
import { LetterArt } from './SiteArt.js';

/** コピーの結果の知らせ（書体の base 層に収める。`tests/site/site-copy-fits-font-base.test.tsx`）。 */
export const COPY_NOTICE = {
  done: 'コピーしました。',
  failed: 'コピーできません。アドレスを選んでコピーしてください。',
} as const;

/** 送る前の案内。感謝と、お返事をお約束できないことを一緒に言う（利用者が言っていない約束は書かない）。 */
const CONTACT_NOTE = 'ご意見・ご要望をいただき、ありがとうございます。個人が空いた時間で動かしているため、すべてのお問い合わせにお返事できるとは限りません。';

/**
 * 「お問い合わせ」（#738・#767）。窓口はメール（`CONTACT_EMAIL`）。宛て先は選んでコピーできる字で出し、「アドレスをコピー」と
 * `mailto:`（「メールを書く」）でも送れる。Issues・SECURITY.md への案内は載せない（利用者の決め 2026-12-09）。
 *
 * 返事の文は、**利用者が言っていない約束（「すべて読んでいます」など）を書かない**。お返事できないこともある、とだけ角を立てずに添える。
 * コピーの結果は `role="status"`（`aria-live`）の知らせで出し、ボタンの字は変えない（`ui-room-header` のコピーと同じ作法）。
 */
export function ContactPage() {
  const copy = useCopyText(CONTACT_EMAIL, { keepFailure: true });
  // 押すたびに知らせをいったん空にしてから入れ直す。同じ結果が続いても DOM が変わり、読み上げが二度目を言う
  const [clearing, setClearing] = useState(false);
  const [local, domain] = CONTACT_EMAIL.split('@');
  return (
    <SitePage id="contact">
      <div className="site-contact">
        <LetterArt />
        <section className="site-contact-body" aria-labelledby="site-contact-title">
          <h2 id="site-contact-title">メールで送ってください</h2>
          <p>要望・困りごと・気づいたことは、下のアドレスへメールで送ってください。</p>
          <div className="site-address">
            {/* 折り返すときは @ の直後で折る（語の途中で割らない）。wbr は字を持たないので、選んだ字・コピーする値は変わらない */}
            <span className="site-address-text">
              {local}@<wbr />
              {domain}
            </span>
          </div>
          <div className="ui-actions site-contact-actions">
            <button
              type="button"
              className="ui-button ui-button--secondary"
              onClick={() => {
                setClearing(true);
                void copy.copy().then(() => setClearing(false));
              }}
            >
              アドレスをコピー
            </button>
            <a className="ui-button" href={`mailto:${CONTACT_EMAIL}`}>
              メールを書く
            </a>
            {/* 知らせはボタンの並びの端に置く。空の間は幅も高さも取らず、字が入っても広い画面では並びの中に収まって周りが動かない */}
            <span className="site-copy-notice" role="status">
              {!clearing && copy.state === 'done' && COPY_NOTICE.done}
              {!clearing && copy.state === 'failed' && COPY_NOTICE.failed}
            </span>
          </div>
          <p className="site-note">{CONTACT_NOTE}</p>
        </section>
      </div>
    </SitePage>
  );
}
