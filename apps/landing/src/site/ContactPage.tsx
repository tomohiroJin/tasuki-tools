import { useCopyText } from '@tasuki/invite-ui';
import { CONTACT_EMAIL } from './site-links.js';
import { SitePage } from './SitePage.js';
import { LetterArt } from './SiteArt.js';

/** コピーの結果の知らせ（書体の base 層に収める。`tests/site/site-copy-fits-font-base.test.tsx`）。 */
const COPY_NOTICE = {
  done: 'コピーしました。',
  failed: 'コピーできません。アドレスを選んでコピーしてください。',
} as const;

/**
 * 「お問い合わせ」（#738・#767）。窓口はメール（`CONTACT_EMAIL`）。宛て先は選んでコピーできる字で出し、「アドレスをコピー」と
 * `mailto:`（「メールを書く」）でも送れる。Issues・SECURITY.md への案内は載せない（利用者の決め 2026-12-09）。
 *
 * 返事の文は、**利用者が言っていない約束（「すべて読んでいます」など）を書かない**。お返事できないこともある、とだけ角を立てずに添える。
 * コピーの結果は `role="status"`（`aria-live`）の知らせで出し、ボタンの字は変えない（`ui-room-header` のコピーと同じ作法）。
 */
export function ContactPage() {
  const copy = useCopyText(CONTACT_EMAIL, { keepFailure: true });
  return (
    <SitePage id="contact">
      <div className="site-contact">
        <LetterArt />
        <section className="site-contact-body" aria-labelledby="site-contact-title">
          <h2 id="site-contact-title">メールで送ってください</h2>
          <p>要望・困りごと・気づいたことは、下のアドレスへメールで送ってください。</p>
          <div className="site-address">
            <span className="site-address-text">{CONTACT_EMAIL}</span>
          </div>
          <div className="ui-actions site-contact-actions">
            <button
              type="button"
              className="ui-button ui-button--secondary"
              onClick={() => {
                void copy.copy();
              }}
            >
              アドレスをコピー
            </button>
            <a className="ui-button" href={`mailto:${CONTACT_EMAIL}`}>
              メールを書く
            </a>
          </div>
          <p className="ui-note" role="status">
            {copy.state === 'done' && COPY_NOTICE.done}
            {copy.state === 'failed' && COPY_NOTICE.failed}
          </p>
          <p className="site-note">個人が空いた時間で動かしているため、お返事できないこともあります。</p>
        </section>
      </div>
    </SitePage>
  );
}
