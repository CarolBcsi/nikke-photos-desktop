"""Offline timing checks for the research navigation buttons."""
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'automation/maanikke'))
from research import ResearchCollector


class Replay(ResearchCollector):
    def __init__(self):
        super().__init__({}, None)
        self.clock = 0
        self.clicks = []

    def capture(self, record=False):
        pass

    def progress(self, phase, **extra):
        pass

    def save_timings(self):
        pass

    def delay(self, seconds):
        self.clock += round(seconds * 1000)

    def input(self, label, locate):
        if locate():
            self.clicks.append(self.clock)


def replay(disappears):
    task = Replay()
    def locate():
        if task.clock >= disappears:
            return None
        return [1008, 1020 if task.clock < 400 else 1004, 139, 43]

    with patch('time.monotonic', lambda: task.clock / 1000):
        task.step('进入', locate)
    return task.clicks


first, retry = replay(10000)
assert first >= 400 + 800 and retry - first >= 2000
assert replay(first + 1700) == [first]
print('Research navigation timing passed')
