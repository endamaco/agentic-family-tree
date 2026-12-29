/* Sign-in with Google: name and address only, with state, nonce and PKCE. */
import { createHash, randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';

const secret = () => randomBytes(32).toString('base64url');

export class Google {
  constructor({ id, secret: clientSecret, redirectUri }) {
    this.id = id;
    this.client = new OAuth2Client({ clientId: id, clientSecret, redirectUri });
  }

  begin() {
    const state = secret(), nonce = secret(), verifier = secret();
    const url = this.client.generateAuthUrl({
      scope: 'openid email profile', state, nonce, prompt: 'select_account',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    });
    return { url, state, nonce, verifier };
  }

  async finish({ code, nonce, verifier }) {
    const { tokens } = await this.client.getToken({ code, codeVerifier: verifier });
    const ticket = await this.client.verifyIdToken({ idToken: tokens.id_token, audience: this.id });
    const who = ticket.getPayload();
    if (!who?.sub || who.nonce !== nonce) throw new Error('Google sent back something unexpected');
    if (!who.email || who.email_verified !== true) throw new Error('Google has not verified this address');
    return { sub: who.sub, email: who.email, name: who.name || '' };
  }
}
