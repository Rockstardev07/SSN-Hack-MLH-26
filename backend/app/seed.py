from sqlmodel import Session as DBSession, select

from .auth import hash_password
from .db import engine, init_db
from .models import User


DEMO_USERS = [
    {
        "name": "Dr. Kavitha Raman",
        "email": "prof@demo.edu",
        "password": "demo1234",
        "role": "professor",
        "roll_number": None,
    },
    {
        "name": "Arjun Nair",
        "email": "arjun@demo.edu",
        "password": "demo1234",
        "role": "student",
        "roll_number": "CS24-101",
        "class_name": "IOT A",
    },
    {
        "name": "Meera Iyer",
        "email": "meera@demo.edu",
        "password": "demo1234",
        "role": "student",
        "roll_number": "CS24-102",
        "class_name": "IOT B",
    },
]


def seed_if_empty() -> None:
    init_db()
    with DBSession(engine) as db:
        existing_prof = db.exec(select(User).where(User.email == "prof@demo.edu")).first()
        if existing_prof:
            return
        seed_demo_data(db)


def seed_demo_data(db: DBSession) -> None:
    """Seed only the default demo login accounts with no fake exams or scripts."""
    for entry in DEMO_USERS:
        existing = db.exec(select(User).where(User.email == entry["email"])).first()
        if existing:
            continue
        db.add(
            User(
                name=entry["name"],
                email=entry["email"],
                password_hash=hash_password(entry["password"]),
                role=entry["role"],
                roll_number=entry["roll_number"],
                class_name=entry.get("class_name"),
            )
        )
    db.commit()


if __name__ == "__main__":
    init_db()
    with DBSession(engine) as session:
        existing = session.exec(select(User).where(User.email == "prof@demo.edu")).first()
        if existing:
            print("Demo accounts already exist.")
        else:
            seed_demo_data(session)
            print("Seeded demo login accounts successfully.")
