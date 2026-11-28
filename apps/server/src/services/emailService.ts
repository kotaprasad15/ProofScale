export class EmailService {
  static async sendPasswordResetToken(email: string, token: string): Promise<void> {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.PASSWORD_RESET_FROM;
    const appUrl = process.env.VITE_APP_URL;
    if (!apiKey || !from || !appUrl) throw new Error('Password recovery email is not configured.');
    const link = new URL('/signin', appUrl);
    if (link.username || link.password || (process.env.NODE_ENV === 'production' && link.protocol !== 'https:') ||
      !['http:', 'https:'].includes(link.protocol)) throw new Error('Invalid password recovery application URL.');
    // Fragments stay out of request URLs, access logs, and referrer headers.
    link.hash = new URLSearchParams({ resetToken: token }).toString();
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [email], subject: 'Reset your Ratecap password',
        text: `Use this link within 15 minutes to reset your password: ${link.toString()}\nIf you did not request this, you can ignore this email.` }),
      signal: AbortSignal.timeout(10_000)
    });
    // Provider responses may contain personal information; never log them.
    if (!response.ok) throw new Error('Password recovery email delivery failed.');
  }
}
