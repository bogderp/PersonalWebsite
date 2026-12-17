import smtplib
import ssl
from email.message import EmailMessage
from typing import Protocol

from app.config import ChatSettings


class Mailer(Protocol):
    def send(self, subject: str, body: str, reply_to: str) -> None: ...


class SmtpMailer:
    def __init__(self, settings: ChatSettings) -> None:
        self._s = settings

    def send(self, subject: str, body: str, reply_to: str) -> None:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = self._s.smtp_from
        msg["To"] = self._s.contact_to
        msg["Reply-To"] = reply_to
        msg.set_content(body)
        with smtplib.SMTP(self._s.smtp_host, self._s.smtp_port, timeout=10) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(self._s.smtp_user, self._s.smtp_password)
            smtp.send_message(msg)
