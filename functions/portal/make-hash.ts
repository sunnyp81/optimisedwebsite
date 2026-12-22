import { randomToken } from '../../portal/lib/crypto';
import { html } from '../../portal/lib/http';
import { HASH_HTML } from '../../portal/lib/ui.generated';

// Public helper page: makes a password hash in the browser. Nothing is sent anywhere.
export const onRequestGet = () => {
  const nonce = randomToken(16);
  return html(HASH_HTML.split('__NONCE__').join(nonce), nonce);
};
