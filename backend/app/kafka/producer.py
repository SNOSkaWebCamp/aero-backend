import logging
from typing import TYPE_CHECKING, Literal

from confluent_kafka import Producer

from app.core.config import settings
from app.schemas.event import BookingEvent

if TYPE_CHECKING:
    from app.models.booking import Booking

logger = logging.getLogger(__name__)


class BookingProducer:
    def __init__(
        self,
        *,
        bootstrap_servers: str | None = None,
        topic: str | None = None,
        flush_timeout: float = 12.0,
    ) -> None:
        self._bootstrap_servers = bootstrap_servers or settings.kafka_bootstrap_servers
        self._topic = topic or settings.kafka_booking_topic
        self._flush_timeout = flush_timeout
        self._producer: Producer | None = None

    @property
    def producer(self) -> Producer:
        if self._producer is None:
            self._producer = Producer(
                {
                    "bootstrap.servers": self._bootstrap_servers,
                    "enable.idempotence": True,
                    "acks": "all",
                    "message.timeout.ms": 10000,
                }
            )
        return self._producer

    def publish(self, event: BookingEvent) -> None:
        errors: list[str] = []

        def delivery_report(err, _msg) -> None:
            if err is not None:
                errors.append(str(err))

        self.producer.produce(
            topic=self._topic,
            key=str(event.booking_id).encode("utf-8"),
            value=event.model_dump_json().encode("utf-8"),
            on_delivery=delivery_report,
        )

        remaining = self.producer.flush(timeout=self._flush_timeout)

        if remaining:
            raise TimeoutError("Kafka delivery timeout")

        if errors:
            raise RuntimeError(errors[0])

    def close(self) -> None:
        if self._producer is not None:
            self._producer.flush(timeout=5.0)
            self._producer = None


_booking_producer: BookingProducer | None = None


def get_booking_producer() -> BookingProducer:
    global _booking_producer
    if _booking_producer is None:
        _booking_producer = BookingProducer()
    return _booking_producer


def close_booking_producer() -> None:
    global _booking_producer
    if _booking_producer is not None:
        try:
            _booking_producer.close()
        except Exception:
            logger.exception("Ошибка при закрытии Kafka producer")
        finally:
            _booking_producer = None


def build_booking_event(
    booking: "Booking",
    *,
    event_type: Literal["booking.created", "booking.status_changed"],
    from_status: str | None = None,
) -> BookingEvent:
    return BookingEvent(
        event_type=event_type,
        booking_id=booking.id,
        equipment_id=booking.equipment_id,
        from_status=from_status,
        to_status=booking.status,
        days=booking.days,
        total_price=booking.total_price,
    )


def publish_booking_event(event: BookingEvent) -> bool:
    if not settings.kafka_enabled:
        return False
    try:
        get_booking_producer().publish(event)
        return True
    except Exception:
        logger.exception(
            "Не удалось отправить событие %s для заявки %s в Kafka",
            event.event_type,
            event.booking_id,
        )
        return False
