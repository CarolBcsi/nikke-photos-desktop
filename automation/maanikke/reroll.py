"""Read-only sampling of the two OPTION CHANGE groups in client coordinates."""
import base64
import ctypes
from ctypes import wintypes

import numpy as np

from collection_vision import COLLECTION_SIZES


def result_crop(frame):
    width, height = frame.shape[1::-1]
    if (width, height) not in COLLECTION_SIZES:
        raise RuntimeError('请将游戏客户区设为 1920×1080 或 2560×1440')
    scale = width / 1920
    crop = frame[round(360*scale):round(840*scale), round(720*scale):round(1200*scale)]
    left = crop[round(415*scale):round(453*scale), round(50*scale):round(210*scale)]
    right = crop[round(415*scale):round(453*scale), round(280*scale):round(435*scale)]
    # Both decision buttons have to be visible, including on a repeat roll.
    if left[:, :, 2].mean() < 190 or right[:, :, 0].mean() < 200:
        return None
    if left[:, :, 0].mean() > 110 or right[:, :, 2].mean() > 110:
        return None
    return crop


class ResultFrames:
    previous = None
    stable = 0

    def update(self, crop):
        if crop is None:
            self.previous = None
            self.stable = 0
            return 'waiting'
        # Ignore the moving arrows, borders and lock glows. Compare each line
        # separately so a single changed digit cannot hide in a panel average.
        scale = crop.shape[1] / 480
        rows = np.stack([crop[round(y*scale)-round(10*scale):round(y*scale)+round(11*scale),
                              round(95*scale):round(395*scale)] for y in (66,102,138,263,299,335)]).astype(np.int16)
        if self.previous is None or (np.abs(self.previous - rows) > 28).sum(axis=(1,2,3)).max() > 25:
            self.previous = rows
            self.stable = 1
            return 'reading'
        self.stable += 1
        if self.stable < 3:
            return 'reading'
        return 'result' if self.stable == 3 else 'same'


def sample(service, encode_png, refresh=False, presence_only=False):
    hwnd = wintypes.HWND(int(service.connection['hwnd']))
    user = ctypes.windll.user32
    user.GetForegroundWindow.restype = wintypes.HWND
    if not user.IsWindow(hwnd):
        raise RuntimeError('游戏窗口已关闭')
    if user.GetForegroundWindow() != hwnd.value or user.IsIconic(hwnd):
        service.reroll_frames.update(None)
        return {'phase': 'background'}
    service.capture(export=False)
    origin = wintypes.POINT()
    user.SetThreadDpiAwarenessContext.restype = wintypes.HANDLE
    previous = user.SetThreadDpiAwarenessContext(wintypes.HANDLE(-4))
    try:
        if not user.ClientToScreen(hwnd, ctypes.byref(origin)):
            raise RuntimeError('无法获取游戏窗口位置')
    finally:
        user.SetThreadDpiAwarenessContext(wintypes.HANDLE(previous))
    crop = result_crop(service.last)
    bounds = [origin.x, origin.y, *service.last.shape[1::-1]]
    if presence_only and crop is not None:
        return {'phase': 'same', 'bounds': bounds}
    result = {'phase': service.reroll_frames.update(crop), 'bounds': bounds}
    if result['phase'] == 'result' or (refresh and result['phase'] == 'same'):
        result['png'] = base64.b64encode(encode_png(crop)).decode()
    return result
