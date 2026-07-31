from pydantic import BaseModel
import datetime
from typing import Optional


class PieceOut(BaseModel):
    id: int
    title: str
    composer: str
    difficulty: Optional[str]
    status: str
    pdf_filename: Optional[str]
    date_added: datetime.datetime

    class Config:
        from_attributes = True


class PieceUpdate(BaseModel):
    title: Optional[str] = None
    composer: Optional[str] = None
    difficulty: Optional[str] = None
    status: Optional[str] = None


class ScheduleEntryCreate(BaseModel):
    piece_id: int
    day_of_week: str


class ScheduleEntryOut(BaseModel):
    id: int
    piece_id: int
    day_of_week: str
    done: bool
    piece_title: str
    piece_composer: str

    class Config:
        from_attributes = True


class ScheduleEntryUpdate(BaseModel):
    done: bool
