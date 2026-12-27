"""Expected-state ROI checks and bounded frame reuse; no game or native calls."""
import json
import os
import sys
import time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
project = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(project / 'automation/maanikke'))
from collection_worker import Collector, Pages, PageDeviation
from collection_vision import ASSETS

class Recognizer:
    sort_visible = True
    def __init__(self): self.last = None; self.calls = []; self.popup = False
    def recognize(self, kind, params, image):
        self.calls.append((kind, params))
        hit = self.popup if kind == 'TemplateMatch' else params['expected'][0]=='^妮姬$' or (
            self.sort_visible and params['expected'][0]=='战斗力')
        return {'hit': hit}

service = Recognizer(); pages = Pages(service)
assert pages.is_page('list')
assert len(service.calls) == 3  # close anchor + two list-specific OCR regions
assert all(call[1].get('expected') != ['详细信息'] for call in service.calls)
assert pages.is_page('list') and len(service.calls) == 3
pages.reset(); assert pages.is_page('list') and len(service.calls) == 6
pages.reset(); service.popup = True
before = len(service.calls)
assert not pages.is_page('list') and len(service.calls) == before + 1
pages.cache['page'] = 'detail'
assert not pages.is_page('list') and len(service.calls) == before + 1

# A different sort label must still work with a visible search glyph and two burst filters.
toolbar = Recognizer()
toolbar.sort_visible = False
toolbar.last = np.zeros((1080,1920,3), dtype=np.uint8)
toolbar.last[193:246,673:736] = np.asarray(Image.open(ASSETS/'search.png').convert('RGB'))[:,:,::-1]
for x in (768,830,837):
    toolbar.last[209:230,x:x+4] = 255
assert Pages(toolbar).is_page('list') and Pages(toolbar).page()=='list'
toolbar.popup = True
assert not Pages(toolbar).is_page('list')
toolbar.popup = False
toolbar.last[209:230,830:841] = 0
assert not Pages(toolbar).is_page('list')

class Job:
    succeeded = True
    def wait(self): return self

class ReuseProbe(Collector):
    def __init__(self):
        super().__init__({'characters': [{}]}, project)
        self.clock = 100.; self.frame_captured_at = self.clock; self.frames = 0; self.clicks = []
        self.actual_page = 'list'
        self.pages = SimpleNamespace(is_page=lambda expected: self.actual_page == expected, page=lambda: self.actual_page)
        self.s = SimpleNamespace(controller=SimpleNamespace(post_click=lambda *p: Job()))
    def capture(self, record=True): self.frames += 1; self.frame_captured_at = self.clock
    def input(self, label, call=None, locate=None):
        click = locate()
        self.clicks.append(click); assert self.s.controller.post_click(*click['point']).wait().succeeded

probe = ReuseProbe()
with patch('collection_worker.time.monotonic', lambda: probe.clock):
    probe.click('confirmed target', [100, 200, 60, 40], {'list'}, fresh=False)
    assert probe.frames == 0 and probe.clicks[-1]['reusedFrame']
    probe.clock += 1
    probe.click('expired frame', [100, 200, 60, 40], {'list'}, fresh=False)
    assert probe.frames == 1 and not probe.clicks[-1]['reusedFrame']
    probe.click('explicit fresh', [100, 200, 60, 40], {'list'}, fresh=True)
    assert probe.frames == 2 and not probe.clicks[-1]['reusedFrame']
    probe.actual_page = 'detail'
    try:
        probe.click('wrong state', [100, 200, 60, 40], {'list'}, fresh=False)
    except PageDeviation:
        pass
    else:
        raise AssertionError('Click allowed after page changed')
    assert len(probe.clicks) == 3

report = {'passed': True, 'gameInputs': 0, 'listChecksOnlyRelevantROIs': True, 'sameFrameRecognitionCached': True, 'newFrameInvalidatesRecognition': True, 'popupBlocksListAction': True, 'freshFrameReusedWithoutRecapture': True, 'expiredFrameRecaptured': True, 'wrongStateNeverClicked': True}
cache = Path(os.environ.get('NIKKE_CACHE_DIR', project.parent / 'codex temp/nikke-desktop')) / 'automation-dev-copy'
(cache / 'stage-reuse-result.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps(report))
