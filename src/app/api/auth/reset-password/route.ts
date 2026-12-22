import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { requestPasswordReset, resetPasswordWithToken } from '@/lib/creatorAuthService';
import { checkRateLimit, getClientIp, hashPassword } from '@/lib/security';

const DATA_DIR = path.join(process.cwd(), 'data');
const USERS_FILE_PATH = path.join(DATA_DIR, 'users.json');

function readUsersSafe(): any[] {
  try {
    if (!fs.existsSync(USERS_FILE_PATH)) return [];
    return JSON.parse(fs.readFileSync(USERS_FILE_PATH, 'utf-8') || '[]');
  } catch {
    return [];
  }
}

function writeUsersSafe(users: any[]) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(USERS_FILE_PATH, JSON.stringify(users, null, 2), 'utf-8');
}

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

    // ── Super Admin Password Reset: Request (strictly limited to SUPER_ADMIN_RESET_EMAIL) ──
    if (action === 'super_admin_request') {
      const recoveryEmail = (process.env.SUPER_ADMIN_RESET_EMAIL || 'jeetchoudhary40@gmail.com').trim().toLowerCase();
      const inputEmail = (identifier || '').trim().toLowerCase();

      if (!inputEmail || inputEmail !== recoveryEmail) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized recovery email for Super Admin password reset.' },
          { status: 403 }
        );
      }

      const gmailUser = process.env.GMAIL_USER;
      const gmailPass = process.env.GMAIL_APP_PASSWORD;

      if (!gmailUser || !gmailPass) {
        return NextResponse.json(
          { success: false, error: 'Email service (GMAIL_USER / GMAIL_APP_PASSWORD) is not configured on the server.' },
          { status: 500 }
        );
      }

      const resetToken = `sa_rst_${Date.now()}_${crypto.randomBytes(16).toString('hex')}`;
      const expiresAt = Date.now() + 3600000; // 1 hour

      const users = readUsersSafe();
      let adminUser = users.find((u: any) => u.role === 'super_admin' || u.id === 'usr_ad_01' || (u.numeric_id || '').toLowerCase() === 'ad-01');

      if (!adminUser) {
        adminUser = {
          id: 'usr_ad_01',
          numeric_id: 'AD-01',
          email: (process.env.ADMIN_EMAIL || 'admin@creatornest.in').trim().toLowerCase(),
          full_name: 'Super Admin',
          role: 'super_admin',
          user_type: 'super_admin',
          plan_tier: 'enterprise',
          permissions: ['all'],
          status: 'active',
          created_at: new Date().toISOString(),
        };
        users.push(adminUser);
      }

      adminUser.reset_token = resetToken;
      adminUser.reset_token_expires = expiresAt;
      adminUser.updated_at = new Date().toISOString();
      writeUsersSafe(users);

      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      });

      await transporter.sendMail({
        from: `"Creator Nest Security" <${gmailUser}>`,
        to: recoveryEmail,
        subject: 'Super Admin Password Reset Code — Creator Nest',
        html: `
          <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0b0f17;color:#f0f6fc;border-radius:12px;border:1px solid #1f2736;">
            <h2 style="color:#00F2FE;margin-top:0;">Super Admin Password Reset</h2>
            <p>A password reset was requested for the <strong>Creator Nest Super Admin Portal</strong> (<code>admin@creatornest.in</code>).</p>
            <p>Enter this reset token on the <code>/admin</code> portal to set a new password. It expires in <strong>1 hour</strong>.</p>
            <div style="padding:14px;background:#131822;border:1px solid #00F2FE;border-radius:8px;font-family:monospace;font-size:14px;word-break:break-all;color:#ffffff;margin:16px 0;">
              ${resetToken}
            </div>
            <p style="font-size:12px;color:#8b949e;">If you did not request this reset, ignore this email immediately.</p>
          </div>
        `,
      });

      return NextResponse.json({
        success: true,
        message: 'A Super Admin password reset code has been sent to the authorized recovery email.',
      });
    }

    // ── Super Admin Password Reset: Confirm ──
    if (action === 'super_admin_confirm') {
      if (!token || !newPassword || newPassword.trim().length < 6) {
        return NextResponse.json(
          { success: false, error: 'Reset token and new password (min 6 characters) are required.' },
          { status: 400 }
        );
      }

      const users = readUsersSafe();
      const adminUser = users.find(
        (u: any) =>
          (u.role === 'super_admin' || u.id === 'usr_ad_01') &&
          u.reset_token === token.trim() &&
          Number(u.reset_token_expires) > Date.now()
      );

      if (!adminUser) {
        return NextResponse.json(
          { success: false, error: 'Invalid or expired Super Admin reset token. Please request a new one.' },
          { status: 400 }
        );
      }

      adminUser.password_hash = await hashPassword(newPassword.trim());
      delete adminUser.password;
      delete adminUser.default_password_plain;
      delete adminUser.reset_token;
      delete adminUser.reset_token_expires;
      adminUser.must_change_password = false;
      adminUser.password_last_changed = new Date().toISOString();
      adminUser.updated_at = new Date().toISOString();
      writeUsersSafe(users);

      return NextResponse.json({
        success: true,
        message: 'Super Admin password updated successfully. You can now log in with admin@creatornest.in and your new password.',
      });
    }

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
