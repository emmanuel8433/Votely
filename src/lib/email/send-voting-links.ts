import { Resend } from "resend";

export interface VoterInviteRecipient {
  id: string;
  email: string;
  full_name?: string | null;
}

export interface SendVotingLinksParams {
  electionTitle: string;
  organizationName?: string;
  startsAt: string;
  endsAt: string;
  inviteUrl: string;
  recipients: VoterInviteRecipient[];
}

export interface SendVotingLinksResult {
  sentIds: string[];
  failedIds: string[];
  skippedIds: string[];
  errors: string[];
}

const PLACEHOLDER_DOMAINS = new Set([
  "example.com",
  "example.org",
  "example.net",
  "test.com",
  "sample.com",
  "sample.org",
  "demo.com",
  "domain.com",
  "email.com",
  "acme.com",
  "organisation.org",
  "organization.org",
  "foo.com",
  "bar.com",
  "localhost",
  "invalid",
]);

function isPlaceholderEmail(email: string): boolean {
  const domain = email.split("@")[1]?.toLowerCase().trim() || "";
  return PLACEHOLDER_DOMAINS.has(domain) || domain.endsWith(".example") || domain.endsWith(".invalid");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

function buildEmailHtml(params: {
  recipientName?: string | null;
  electionTitle: string;
  organizationName?: string;
  startsAt: string;
  endsAt: string;
  inviteUrl: string;
}): string {
  const greeting = params.recipientName?.trim()
    ? `Hi ${escapeHtml(params.recipientName.trim())},`
    : "Hello,";
  const safeTitle = escapeHtml(params.electionTitle);
  const safeOrg = params.organizationName ? escapeHtml(params.organizationName) : "Your organization";
  const safeUrl = escapeHtml(params.inviteUrl);
  const opensAt = escapeHtml(formatDateTime(params.startsAt));
  const closesAt = escapeHtml(formatDateTime(params.endsAt));

  return `
<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#f4f7fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#112240;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
            <tr>
              <td style="background-color:#0f172a;padding:24px 32px;">
                <span style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;">Votely<span style="color:#14b8a6;">.</span></span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">${greeting}</p>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">
                  <strong>${safeOrg}</strong> has invited you to cast your ballot in <strong>${safeTitle}</strong>.
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
                  <tr>
                    <td style="padding:16px 20px;font-size:13px;line-height:1.6;color:#334155;">
                      <div><strong>Opens:</strong> ${opensAt}</div>
                      <div><strong>Closes:</strong> ${closesAt}</div>
                    </td>
                  </tr>
                </table>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                  <tr>
                    <td style="border-radius:10px;background-color:#0f172a;">
                      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 26px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">
                        Go to Ballot
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;font-size:12px;color:#64748b;line-height:1.5;">
                  If the button above doesn&apos;t work, copy and paste this link into your browser:
                </p>
                <p style="margin:0 0 24px;font-size:12px;word-break:break-all;">
                  <a href="${safeUrl}" style="color:#0d9488;text-decoration:underline;">${safeUrl}</a>
                </p>
                <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0;" />
                <p style="margin:0;font-size:12px;color:#64748b;line-height:1.5;">
                  <strong>Secret Ballot Guarantee:</strong> Your vote is decoupled from your identity—no administrator can see how you voted. Sign in with this email address to verify your eligibility.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim();
}

function buildEmailText(params: {
  recipientName?: string | null;
  electionTitle: string;
  organizationName?: string;
  startsAt: string;
  endsAt: string;
  inviteUrl: string;
}): string {
  const greeting = params.recipientName?.trim()
    ? `Hi ${params.recipientName.trim()},`
    : "Hello,";
  const org = params.organizationName || "Your organization";

  return [
    greeting,
    "",
    `${org} has invited you to cast your ballot in "${params.electionTitle}".`,
    "",
    `Opens: ${formatDateTime(params.startsAt)}`,
    `Closes: ${formatDateTime(params.endsAt)}`,
    "",
    `Vote here: ${params.inviteUrl}`,
    "",
    "Sign in with this email address to verify your eligibility. Your ballot is secret and decoupled from your identity.",
  ].join("\n");
}

/**
 * Sends voting link emails in batches of up to 100 using Resend.
 */
export async function sendVotingLinks(
  params: SendVotingLinksParams
): Promise<SendVotingLinksResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Email service is not configured. Set RESEND_API_KEY (and EMAIL_FROM) in your environment variables."
    );
  }

  const fromAddress =
    process.env.EMAIL_FROM?.trim() || "Votely <onboarding@resend.dev>";
  const resend = new Resend(apiKey);

  const sentIds: string[] = [];
  const failedIds: string[] = [];
  const skippedIds: string[] = [];
  const errors: string[] = [];

  const deliverableRecipients: VoterInviteRecipient[] = [];
  for (const recipient of params.recipients) {
    if (isPlaceholderEmail(recipient.email)) {
      skippedIds.push(recipient.id);
    } else {
      deliverableRecipients.push(recipient);
    }
  }

  if (skippedIds.length > 0) {
    errors.push(
      `Skipped ${skippedIds.length} placeholder email(s) (e.g. @example.com) that Resend rejects.`
    );
  }

  const BATCH_SIZE = 100;
  for (let i = 0; i < deliverableRecipients.length; i += BATCH_SIZE) {
    const batch = deliverableRecipients.slice(i, i + BATCH_SIZE);

    const payload = batch.map((recipient) => ({
      from: fromAddress,
      to: [recipient.email],
      subject: `You're invited to vote: ${params.electionTitle}`,
      html: buildEmailHtml({
        recipientName: recipient.full_name,
        electionTitle: params.electionTitle,
        organizationName: params.organizationName,
        startsAt: params.startsAt,
        endsAt: params.endsAt,
        inviteUrl: params.inviteUrl,
      }),
      text: buildEmailText({
        recipientName: recipient.full_name,
        electionTitle: params.electionTitle,
        organizationName: params.organizationName,
        startsAt: params.startsAt,
        endsAt: params.endsAt,
        inviteUrl: params.inviteUrl,
      }),
    }));

    try {
      const { error } = await resend.batch.send(payload);
      if (!error) {
        sentIds.push(...batch.map((r) => r.id));
        continue;
      }

      // If batch fails (e.g., 422 validation_error on one address), fall back to per-recipient sends
      // so valid addresses still succeed and we can report the exact offending email.
      for (let j = 0; j < batch.length; j++) {
        const recipient = batch[j];
        const singlePayload = payload[j];
        try {
          const { error: singleErr } = await resend.emails.send(singlePayload);
          if (singleErr) {
            failedIds.push(recipient.id);
            errors.push(`${recipient.email}: ${singleErr.message || "Delivery failed"}`);
          } else {
            sentIds.push(recipient.id);
          }
        } catch (singleEx: unknown) {
          failedIds.push(recipient.id);
          errors.push(
            `${recipient.email}: ${singleEx instanceof Error ? singleEx.message : "Delivery failed"}`
          );
        }
      }
    } catch (err: unknown) {
      failedIds.push(...batch.map((r) => r.id));
      errors.push(err instanceof Error ? err.message : "Unexpected email delivery error");
    }
  }

  return { sentIds, failedIds, skippedIds, errors };
}
