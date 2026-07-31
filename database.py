from sqlalchemy import create_engine, Column, Integer, String, Boolean, ForeignKey, DateTime
from sqlalchemy.orm import declarative_base, relationship, sessionmaker
import datetime

DATABASE_URL = "sqlite:///./piano.db"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class Piece(Base):
    __tablename__ = "pieces"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    composer = Column(String, nullable=False, index=True)
    difficulty = Column(String, nullable=True)  # free text, e.g. "Grade 6", "Advanced"
    status = Column(String, default="to-learn")  # to-learn / learning / learned
    pdf_filename = Column(String, nullable=True)
    date_added = Column(DateTime, default=datetime.datetime.utcnow)

    schedule_entries = relationship(
        "ScheduleEntry", back_populates="piece", cascade="all, delete-orphan"
    )


class ScheduleEntry(Base):
    __tablename__ = "schedule_entries"

    id = Column(Integer, primary_key=True, index=True)
    piece_id = Column(Integer, ForeignKey("pieces.id"), nullable=False)
    day_of_week = Column(String, nullable=False)  # "Monday", "Tuesday", ...
    done = Column(Boolean, default=False)

    piece = relationship("Piece", back_populates="schedule_entries")


def init_db():
    Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
