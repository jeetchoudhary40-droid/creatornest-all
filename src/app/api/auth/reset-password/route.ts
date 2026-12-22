import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { requestPasswordReset, resetPasswordWithToken } from '@/lib/creatorAuthService';
import { checkRateLimit, getClientIp } from '@/lib/security';

export async function POST(req: NextRequest) {
  try {
    const clientIp = getClientIp(req);
    const rateCheck = checkRateLimit(`reset_pwd_${clientIp}`, 5, 60000);
    if (!rateCheck.success) {
      return NextResponse.json(
        {
          success: false,
          error: `Too many reset requests. Please wait ${rateCheck.resetInSec} seconds before trying again.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { action, identifier, token, newPassword } = body;

    // Mode 1: Request Password Reset (sends token via email only — never returned in API response)
    if (action === 'request' || !token) {
      if (!identifier || !identifier.trim()) {
        return NextResponse.json(
          { success: false, error: 'Please enter your Creator ID (e.g. CR-102) or registered email address.' },
          { status: 400 }
        );
      }

      const res = await requestPasswordReset(identifier);
      if (!res.success || !res.token || !res.user?.email) {
        return NextResponse.json(
          { success: false, error: res.error || 'Unable to process password reset request.' },
          { status: res.error?.includes('Administrator') ? 403 : 404 }
        );
      }

      const gmailUser = process.env.GMAIL_USER;
      const gmailPass = process.env.GMAIL_APP_PASSWORD;

      if (!gmailUser || !gmailPass) {
        return NextResponse.json(
          { success: false, error: 'Email service is not configured. Please contact the administrator.' },
          { status: 500 }
        );
      }

      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      });

      await transporter.sendMail({
        from: `"Creator Nest" <${gmailUser}>`,
        to: res.user.email,
        subject: 'Your Creator Nest Password Reset Code',
        html: `
          <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0b0f17;color:#f0f6fc;border-radius:12px;border:1px solid #1f2736;">
            <h2 style="color:#00F2FE;margin-top:0;">Password Reset Request</h2>
            <p>Hi ${res.user.full_name} (${res.user.numeric_id}),</p>
            <p>Use the reset token below on the Creator Nest login page to set a new password. This code expires in <strong>1 hour</strong>.</p>
            <div style="padding:14px;background:#131822;border:1px solid #00F2FE;border-radius:8px;font-family:monospace;font-size:14px;word-break:break-all;color:#ffffff;margin:16px 0;">
              ${res.token}
            </div>
            <p style="font-size:12px;color:#8b949e;">If you did not request this password reset, you can safely ignore this email.</p>
          </div>
        `,
      });

      return NextResponse.json({
        success: true,
        message: 'If the account is eligible, a password reset code has been sent to the registered email address.',
        user: {
          numeric_id: res.user.numeric_id,
          full_name: res.user.full_name,
        },
      });
    }

    // Mode 2: Confirm Password Reset with Token
    if (!newPassword || newPassword.trim().length < 6) {
      return NextResponse.json(
        { success: false, error: 'New password must be at least 6 characters long.' },
        { status: 400 }
      );
    }

    const resetRes = await resetPasswordWithToken(token.trim(), newPassword);
    if (!resetRes.success) {
      return NextResponse.json({ success: false, error: resetRes.error }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: resetRes.message,
    });
  } catch (err: any) {
    console.error('POST /api/auth/reset-password error:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to process password reset.' },
      { status: 500 }
    );
  }
}
