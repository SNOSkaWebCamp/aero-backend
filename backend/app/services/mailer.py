import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings
from seed_catalog import DEMO_EMAILS

LOCAL_FROM = "AERO <no-reply@aero.test>"


class MailDeliveryError(Exception):
    pass


def send_email_code(recipient: str, code: str, purpose: str) -> None:
    message = EmailMessage()
    message["To"] = recipient
    message["Subject"] = (
        "AERO — подтверждение регистрации" if purpose == "register" else "AERO — код входа"
    )
    message.set_content(f"Ваш код для AERO: {code}\n\nКод действует 5 минут.")

    try:
        if recipient.casefold() in DEMO_EMAILS:
            # Keep fixture mail in the local mailbox when external SMTP is enabled.
            message["From"] = LOCAL_FROM
            with smtplib.SMTP("mailpit", 1025, timeout=5) as smtp:
                smtp.send_message(message)
            return

        message["From"] = settings.mail_from
        security = settings.smtp_security
        if settings.smtp_username and security == "none":
            raise MailDeliveryError("SMTP credentials require TLS.")

        if security == "ssl":
            connection = smtplib.SMTP_SSL(
                settings.smtp_host, settings.smtp_port, timeout=5,
                context=ssl.create_default_context(),
            )
        else:
            connection = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=5)

        with connection as smtp:
            if security == "starttls":
                smtp.starttls(context=ssl.create_default_context())
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password.get_secret_value())
            smtp.send_message(message)
    except (OSError, ValueError, smtplib.SMTPException) as error:
        raise MailDeliveryError("Unable to deliver email.") from error
