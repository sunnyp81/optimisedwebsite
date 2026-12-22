import { randomToken } from '../../portal/lib/crypto';
import { html } from '../../portal/lib/http';
import { APP_HTML } from '../../portal/lib/ui.generated';

export const onRequestGet = () => {
  const nonce = randomToken(16);
  return html(APP_HTML.split('__NONCE__').join(nonce), nonce);
};
