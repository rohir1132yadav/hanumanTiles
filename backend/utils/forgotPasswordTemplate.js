const forgotPasswordTemplate = ({ name, otp }) => {
  return `
  <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #f9fafb; border-radius: 12px;">
    <div style="background: #059669; color: white; padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
      <h2 style="margin: 0; font-size: 20px;">Hanuman Tiles</h2>
    </div>
    <div style="background: white; padding: 28px 24px; border-radius: 0 0 8px 8px; border: 1px solid #e5e7eb;">
      <p style="margin: 0 0 12px; color: #374151; font-size: 15px;">Dear <strong>${name}</strong>,</p>
      <p style="margin: 0 0 16px; color: #374151; font-size: 14px; line-height: 1.5;">
        We received a request to reset the password for your Hanuman Tiles account.
        Use the OTP below to reset your password. This code is valid for <strong>1 hour</strong>.
      </p>
      <div style="background: #f0fdf4; border: 1px solid #bbf7d0; padding: 16px; text-align: center; border-radius: 8px; margin: 16px 0;">
        <span style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #059669;">${otp}</span>
      </div>
      <p style="margin: 16px 0 0; color: #6b7280; font-size: 12px;">
        If you did not request this, please ignore this email or contact support.
      </p>
    </div>
    <p style="text-align: center; color: #9ca3af; font-size: 11px; margin-top: 16px;">
      &copy; ${new Date().getFullYear()} Hanuman Tiles. All rights reserved.
    </p>
  </div>
  `;
};

export default forgotPasswordTemplate;
