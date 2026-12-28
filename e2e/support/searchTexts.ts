/** Ordinary search texts that look like a secret parameter. Every way back to them must keep them. */
export const searchTexts = [
  'HTTP code=404',
  'code=404',
  'token=abc',
  'state=on',
  'a&code=1',
  'a;code=1',
  '?token=x',
  '#token=x',
  '/verify?token=x',
  '100% a+b %3Fcode%3D1',
];
