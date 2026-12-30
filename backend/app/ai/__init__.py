import os
from . import stub, live


def get_ai_mode() -> str:
    return os.getenv("AI_MODE", "stub").strip().lower()


def _provider():
    mode = get_ai_mode()
    if mode == "live":
        return live
    return stub


def extract_exam(*args, **kwargs):
    return _provider().extract_exam(*args, **kwargs)


def evaluate_script(*args, **kwargs):
    return _provider().evaluate_script(*args, **kwargs)


def transcribe_pages(*args, **kwargs):
    return _provider().transcribe_pages(*args, **kwargs)


def evaluate_question(*args, **kwargs):
    return _provider().evaluate_question(*args, **kwargs)


def evaluate_question_batch(*args, **kwargs):
    return _provider().evaluate_question_batch(*args, **kwargs)


def tutor_reply(*args, **kwargs):
    return _provider().tutor_reply(*args, **kwargs)


def generate_practice(*args, **kwargs):
    return _provider().generate_practice(*args, **kwargs)


def grade_practice(*args, **kwargs):
    return _provider().grade_practice(*args, **kwargs)


def check_consistency(*args, **kwargs):
    return _provider().check_consistency(*args, **kwargs)
