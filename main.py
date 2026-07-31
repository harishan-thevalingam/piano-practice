import os
import shutil
from typing import Optional, List

from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Form
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from database import init_db, get_db, Piece, ScheduleEntry
from schemas import PieceOut, PieceUpdate, ScheduleEntryCreate, ScheduleEntryOut, ScheduleEntryUpdate

PDF_DIR = os.path.join(os.path.dirname(__file__), "pdfs")
os.makedirs(PDF_DIR, exist_ok=True)

app = FastAPI(title="Piano Practice Manager")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()


# ---------- Pieces ----------

@app.post("/pieces", response_model=PieceOut)
def create_piece(
    title: str = Form(...),
    composer: str = Form(...),
    difficulty: Optional[str] = Form(None),
    status: str = Form("to-learn"),
    pdf: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
):
    pdf_filename = None
    if pdf is not None:
        pdf_filename = f"{title}_{composer}_{pdf.filename}".replace(" ", "_")
        dest_path = os.path.join(PDF_DIR, pdf_filename)
        with open(dest_path, "wb") as f:
            shutil.copyfileobj(pdf.file, f)

    piece = Piece(
        title=title,
        composer=composer,
        difficulty=difficulty,
        status=status,
        pdf_filename=pdf_filename,
    )
    db.add(piece)
    db.commit()
    db.refresh(piece)
    return piece


@app.get("/pieces", response_model=List[PieceOut])
def list_pieces(
    composer: Optional[str] = None,
    status: Optional[str] = None,
    sort_by: str = "composer",
    db: Session = Depends(get_db),
):
    query = db.query(Piece)
    if composer:
        query = query.filter(Piece.composer.ilike(f"%{composer}%"))
    if status:
        query = query.filter(Piece.status == status)

    sort_column = {"composer": Piece.composer, "title": Piece.title, "status": Piece.status}.get(
        sort_by, Piece.composer
    )
    query = query.order_by(sort_column)
    return query.all()


@app.get("/pieces/{piece_id}/pdf")
def get_piece_pdf(piece_id: int, db: Session = Depends(get_db)):
    piece = db.query(Piece).filter(Piece.id == piece_id).first()
    if not piece or not piece.pdf_filename:
        raise HTTPException(status_code=404, detail="PDF not found")
    path = os.path.join(PDF_DIR, piece.pdf_filename)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="PDF file missing on disk")
    return FileResponse(path, media_type="application/pdf")


@app.patch("/pieces/{piece_id}", response_model=PieceOut)
def update_piece(piece_id: int, update: PieceUpdate, db: Session = Depends(get_db)):
    piece = db.query(Piece).filter(Piece.id == piece_id).first()
    if not piece:
        raise HTTPException(status_code=404, detail="Piece not found")
    for field, value in update.dict(exclude_unset=True).items():
        setattr(piece, field, value)
    db.commit()
    db.refresh(piece)
    return piece


@app.delete("/pieces/{piece_id}")
def delete_piece(piece_id: int, db: Session = Depends(get_db)):
    piece = db.query(Piece).filter(Piece.id == piece_id).first()
    if not piece:
        raise HTTPException(status_code=404, detail="Piece not found")
    if piece.pdf_filename:
        path = os.path.join(PDF_DIR, piece.pdf_filename)
        if os.path.exists(path):
            os.remove(path)
    db.delete(piece)
    db.commit()
    return {"ok": True}


# ---------- Schedule ----------

@app.post("/schedule", response_model=ScheduleEntryOut)
def create_schedule_entry(entry: ScheduleEntryCreate, db: Session = Depends(get_db)):
    piece = db.query(Piece).filter(Piece.id == entry.piece_id).first()
    if not piece:
        raise HTTPException(status_code=404, detail="Piece not found")
    new_entry = ScheduleEntry(piece_id=entry.piece_id, day_of_week=entry.day_of_week)
    db.add(new_entry)
    db.commit()
    db.refresh(new_entry)
    return _to_schedule_out(new_entry)


@app.get("/schedule", response_model=List[ScheduleEntryOut])
def list_schedule(db: Session = Depends(get_db)):
    entries = db.query(ScheduleEntry).all()
    return [_to_schedule_out(e) for e in entries]


@app.patch("/schedule/{entry_id}", response_model=ScheduleEntryOut)
def update_schedule_entry(entry_id: int, update: ScheduleEntryUpdate, db: Session = Depends(get_db)):
    entry = db.query(ScheduleEntry).filter(ScheduleEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Schedule entry not found")
    entry.done = update.done
    db.commit()
    db.refresh(entry)
    return _to_schedule_out(entry)


@app.delete("/schedule/{entry_id}")
def delete_schedule_entry(entry_id: int, db: Session = Depends(get_db)):
    entry = db.query(ScheduleEntry).filter(ScheduleEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Schedule entry not found")
    db.delete(entry)
    db.commit()
    return {"ok": True}


def _to_schedule_out(entry: ScheduleEntry) -> ScheduleEntryOut:
    return ScheduleEntryOut(
        id=entry.id,
        piece_id=entry.piece_id,
        day_of_week=entry.day_of_week,
        done=entry.done,
        piece_title=entry.piece.title,
        piece_composer=entry.piece.composer,
    )


app.mount("/", StaticFiles(directory="../frontend/static", html=True), name="static")
