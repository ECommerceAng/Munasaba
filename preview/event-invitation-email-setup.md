# Activate event invitation emails

1. In the EmailJS account used for customer account emails, create a new email template.
2. Set **To Email** to `{{to_email}}`, **To Name** to `{{to_name}}`, and the subject to `You’re invited to {{event_name}} | Munasaba`.
3. Paste the HTML from [event-invitation-email.html](./event-invitation-email.html) into the template body and save it. The remaining variables are inviter_name, event_name, event_role and event_url.
4. Put the new template ID into `emailjs.invitationTemplateId` in both existing environment files. The existing accountServiceId and accountPublicKey are reused; the template must belong to that same EmailJS account/service.
5. Click Resend email next to a pending invite, or create a new invite. Success appears only after EmailJS accepts the message. If delivery fails, the invitation remains available inside My Events and can be retried.

The template ID is currently intentionally empty because no invitation template exists yet. No real test email was sent. A localhost event link opens only on the sender’s computer; deployment must use the publicly reachable site URL for other recipients.
