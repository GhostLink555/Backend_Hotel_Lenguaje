const nodemailer = require('nodemailer');
const AppError = require('./AppError');
const { getSmtpConfig } = require('../config/env');

/**
 * Escapes HTML special characters to prevent markup injection in email templates.
 * @param {string} value - Raw text value.
 * @returns {string} Escaped string.
 */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Builds a Nodemailer transporter from validated SMTP environment configuration.
 * @returns {{ transporter: import('nodemailer').Transporter, from: string }}
 */
function createTransporter() {
  let smtp;
  try {
    smtp = getSmtpConfig();
  } catch (err) {
    throw new AppError(err.message, 500);
  }

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  return { transporter, from: smtp.from };
}

/**
 * Wraps HTML email body in a clean Spanish hotel layout.
 * @param {string} title - Email heading.
 * @param {string} bodyHtml - Inner HTML content.
 * @returns {string} Complete HTML document.
 */
function buildEmailLayout(title, bodyHtml) {
  return `
    <div style="font-family: Arial, sans-serif; background-color: #f5f7fa; padding: 24px; color: #1f2937;">
      <div style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; padding: 28px; border: 1px solid #e5e7eb;">
        <h2 style="margin-top: 0; color: #0f172a;">${escapeHtml(title)}</h2>
        ${bodyHtml}
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;" />
        <p style="font-size: 12px; color: #6b7280; margin: 0;">
          Este es un mensaje automático del sistema de gestión del hotel. Por favor, no respondas a este correo.
        </p>
      </div>
    </div>
  `.trim();
}

/**
 * Sends an email via Nodemailer and normalizes delivery errors to AppError.
 * @param {{ to: string, subject: string, html: string, text: string }} mailOptions
 */
async function sendMail({ to, subject, html, text }) {
  const { transporter, from } = createTransporter();

  try {
    await transporter.sendMail({
      from,
      to,
      subject,
      text,
      html,
    });
  } catch (err) {
    console.error('Error sending email via Nodemailer:', err);
    throw new AppError('No se pudo enviar el correo electrónico.', 500);
  }
}

/**
 * Sends the initial confirmation email with a reset link/button.
 * @param {string} to - Recipient email address.
 * @param {string} userName - Recipient display name.
 * @param {string} confirmationUrl - Password reset confirmation URL.
 */
async function sendPasswordResetConfirmationEmail(to, userName, confirmationUrl) {
  const safeName = escapeHtml(userName || 'usuario');
  const safeUrl = escapeHtml(confirmationUrl);

  const html = buildEmailLayout(
    'Confirmación de restablecimiento de contraseña',
    `
      <p>Hola <strong>${safeName}</strong>,</p>
      <p>Recibimos una solicitud para restablecer la contraseña de tu cuenta del hotel.</p>
      <p>Para confirmar que realizaste esta solicitud y generar una nueva contraseña temporal, haz clic en el siguiente botón:</p>
      <p style="text-align: center; margin: 28px 0;">
        <a href="${safeUrl}" style="display: inline-block; background-color: #1d4ed8; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-weight: bold;">
          Confirmar restablecimiento
        </a>
      </p>
      <p style="font-size: 13px; color: #4b5563;">
        Si el botón no funciona, copia y pega este enlace en tu navegador:<br />
        <a href="${safeUrl}" style="color: #1d4ed8; word-break: break-all;">${safeUrl}</a>
      </p>
      <p style="font-size: 13px; color: #6b7280;">Si no solicitaste este cambio, puedes ignorar este correo de forma segura.</p>
    `
  );

  const text = `Hola ${userName || 'usuario'}, recibimos una solicitud para restablecer tu contraseña. Confirma aquí: ${confirmationUrl}`;

  await sendMail({
    to,
    subject: 'Confirma el restablecimiento de tu contraseña',
    html,
    text,
  });
}

/**
 * Sends the generated temporary alphanumeric password after confirmation.
 * @param {string} to - Recipient email address.
 * @param {string} userName - Recipient display name.
 * @param {string} temporaryPassword - Generated temporary alphanumeric password.
 */
async function sendTemporaryPasswordEmail(to, userName, temporaryPassword) {
  const safeName = escapeHtml(userName || 'usuario');
  const safePassword = escapeHtml(temporaryPassword);

  const html = buildEmailLayout(
    'Tu nueva contraseña temporal',
    `
      <p>Hola <strong>${safeName}</strong>,</p>
      <p>Tu solicitud de restablecimiento de contraseña ha sido confirmada. Tu nueva contraseña temporal es:</p>
      <div style="background-color: #f3f4f6; border: 1px dashed #9ca3af; border-radius: 6px; padding: 14px; text-align: center; margin: 20px 0;">
        <code style="font-size: 20px; font-weight: bold; letter-spacing: 2px; color: #111827;">${safePassword}</code>
      </div>
      <p>Por seguridad, inicia sesión con esta contraseña temporal y cámbiala lo antes posible.</p>
    `
  );

  const text = `Hola ${userName || 'usuario'}, tu nueva contraseña temporal es: ${temporaryPassword}`;

  await sendMail({
    to,
    subject: 'Tu nueva contraseña temporal - Sistema del Hotel',
    html,
    text,
  });
}

module.exports = {
  sendPasswordResetConfirmationEmail,
  sendTemporaryPasswordEmail,
};
