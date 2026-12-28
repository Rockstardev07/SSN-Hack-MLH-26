"""Quick end-to-end test for screen capture + Gemini Vision agent."""
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")

from screen_capture import capture_screen
from agent import ScreenLearningAgent

cap = capture_screen()
print(f"Captured screen: {cap.width}x{cap.height}, JPEG size={len(cap.jpeg_bytes)/1024:.1f} KB")

agent = ScreenLearningAgent()
res, model = agent.analyze(
    cap.jpeg_bytes,
    "Briefly describe what is on screen and give one quick study tip.",
    mode="watch",
)
print(f"Model used: {model}")
print(f"Detected activity: {res.detected_activity}")
print(f"Reply: {res.reply}")
print(f"Next step: {res.next_step}")
print(f"Action: {res.action.model_dump()}")
