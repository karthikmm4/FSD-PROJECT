const nodemailer = require('nodemailer');

function isEmailConfigured() {
  if (process.env.NODE_ENV === 'test') return false;
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;
  return Boolean(
    user &&
      pass &&
      user !== 'your_email' &&
      pass !== 'your_email_app_password'
  );
}

function createTransporter() {
  if (!isEmailConfigured()) return null;

  if (process.env.EMAIL_HOST) {
    return nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: Number(process.env.EMAIL_PORT) || 587,
      secure: process.env.EMAIL_SECURE === 'true',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
      }
    });
  }

  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  });
}

/**
 * Sends a password reset email containing a one-time reset token and URL.
 * Gracefully skips SMTP delivery when email credentials are not configured.
 */
async function sendPasswordResetEmail({ to, fullName, resetUrl, resetToken }) {
  const transporter = createTransporter();

  if (!transporter) {
    if (process.env.NODE_ENV !== 'test') {
      console.info(
        `[EmailService] SMTP credentials not configured. Password reset link for ${to}: ${resetUrl}`
      );
    }
    return { sent: false, reason: 'Email transport is not configured in .env' };
  }

  const from = process.env.EMAIL_FROM || process.env.EMAIL_USER;

  const info = await transporter.sendMail({
    from: `"FOOTPRINT Travel Planner" <${from}>`,
    to,
    subject: 'FOOTPRINT – Password Reset Request',
    text: [
      `Hello ${fullName || 'Traveller'},`,
      '',
      'We received a request to reset your FOOTPRINT account password.',
      `Reset your password using this link (valid for 15 minutes): ${resetUrl}`,
      '',
      `Or enter this reset token manually: ${resetToken}`,
      '',
      'If you did not request this, you can safely ignore this email.'
    ].join('\n'),
    html: `
      <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;padding:24px;border:1px solid #e4dfd0;border-radius:12px;">
        <h2 style="color:#123D32;margin-top:0;">FOOTPRINT Password Reset</h2>
        <p>Hello ${fullName || 'Traveller'},</p>
        <p>We received a request to reset your FOOTPRINT account password. This link is valid for <strong>15 minutes</strong>.</p>
        <p style="margin:24px 0;">
          <a href="${resetUrl}" style="background:#237A57;color:#fff;padding:12px 22px;border-radius:99px;text-decoration:none;font-weight:600;">Reset Password</a>
        </p>
        <p style="font-size:13px;color:#5d675f;">If the button doesn't work, use this reset token on the reset page:<br><code>${resetToken}</code></p>
        <p style="font-size:12px;color:#5d675f;">If you didn't request a password reset, please ignore this email.</p>
      </div>
    `
  });

  return { sent: true, messageId: info.messageId };
}

module.exports = {
  isEmailConfigured,
  sendPasswordResetEmail
};
