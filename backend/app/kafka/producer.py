from confluent_kafka import Producer

from app.core.config import settings
from app.schemas.event import BookingEvent


class BookingProducer:
    def __init__(self):
        self.producer = Producer({
            "bootstrap.servers": settings.kafka_bootstrap_servers,
            "enable.idempotence": True,
            "acks": "all",
            "message.timeout.ms": 10000,
        })

    def publish(self, event: BookingEvent) -> None:
        errors = []

        def delivery_report(err, msg):
            if err is not None:
                errors.append(str(err))

        self.producer.produce(
            topic=settings.kafka_booking_topic,
            key=str(event.booking_id).encode("utf-8"),
            value=event.model_dump_json().encode("utf-8"),
            on_delivery=delivery_report,
        )

        remaining = self.producer.flush(timeout=12)

        if remaining:
            raise TimeoutError("Kafka delivery timeout")

        if errors:
            raise RuntimeError(errors[0])