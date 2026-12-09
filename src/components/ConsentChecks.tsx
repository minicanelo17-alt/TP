import { CONSENT_FIELDS } from "@/lib/consent-shared";

/**
 * Two separate, unchecked-by-default consents required by 152-FZ:
 * consent to personal-data processing and acceptance of the privacy policy.
 * Fields are sent as pdConsent / policyConsent = "on" and verified on the server.
 */
export default function ConsentChecks({ publication }: { publication?: string }) {
  return (
    <div className="consent-group">
      <label className="consent">
        <input type="checkbox" name={CONSENT_FIELDS.personalData} required />
        <span>
          Даю <a href="/consent" target="_blank" rel="noopener">согласие на обработку персональных данных</a>
        </span>
      </label>
      <label className="consent">
        <input type="checkbox" name={CONSENT_FIELDS.policy} required />
        <span>
          Ознакомлен(а) и согласен(на) с <a href="/privacy" target="_blank" rel="noopener">Политикой конфиденциальности</a>
        </span>
      </label>
      {publication && (
        <label className="consent">
          <input type="checkbox" name={CONSENT_FIELDS.publication} required />
          <span>{publication}</span>
        </label>
      )}
    </div>
  );
}
