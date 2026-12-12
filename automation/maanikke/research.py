"""国服循环室，坐标以 1920×1080 客户区为基准。"""
from collection_worker import Collector, Pages, OUTPOST_BUTTONS, PageDeviation, safe_point
from worker import encode_png

# 名称中心、数字相对名称的纵向偏移、配套图标区域。
CARDS = {
    'Attacker': (995, 69, 39, (945,192,41,51)),
    'Defender': (1122, 120, 43, (1071,255,43,56)),
    'Supporter': (1251, 193, 43, (1197,329,45,53)),
    'common': (963, 430, 51, (927,306,70,106)),
    'ELYSION': (705, 582, 43, (670,683,54,35)),
    'MISSILIS': (842, 660, 43, (798,758,69,45)),
    'TETRA': (972, 735, 43, (925,832,77,37)),
    'PILGRIM': (1108, 813, 43, (1069,913,59,39)),
    'ABNORMAL': (1254, 893, 43, (1214,992,65,38)),
}

class ResearchPages(Pages):
    def room(self):
        return self.match('research-title', [5,15,92,46], .87)['hit']

    def outpost_entry(self):
        entry = self.match('research-outpost', [400,755,390,213], .82)
        if entry['hit'] and self.is_page('hall'):
            return entry['box']

    def recycling_entry(self):
        button = self.match(*OUTPOST_BUTTONS[1], .9)
        if button['hit'] and self.matches_two(OUTPOST_BUTTONS) and not self.enter_button():
            return button['box']

    def enter_button(self):
        if self.match('research-dialog', [700,625,180,110], .9)['hit']:
            button = self.match('research-enter', [965,965,250,115], .9)
            if button['hit']:
                return button['box']

    def levels(self):
        values = {}
        for key, (x, y, offset, icon) in CARDS.items():
            label = self.match('research-'+key, [x-55,y-28,110,56], .84)
            if not label['hit']:
                continue
            ix,iy,iw,ih = icon
            if not self.match('research-'+key+'-icon', [ix-26,iy-26,iw+52,ih+52], .85)['hit']:
                continue
            left, top, width, height = label['box']
            cx, cy = left+width//2, top+height//2+offset
            w,h = (68,23) if key=='common' else (43,15)
            # 整屏检测会把连续的 55 截掉一位，直接用整块数字区域做单行识别。
            result = self.recognize('OCR', {'roi':[cx-w,cy-h,2*w,2*h], 'only_rec':True,
                                             'expected':['^[0-9]{1,3}$'], 'threshold':.95})
            texts = self.texts(result)
            if len(texts)==1:
                values[key] = int(texts[0])
        return values


class ResearchCollector(Collector):
    def step(self, label, locate):
        # 入场动画期间按钮已经可见，但游戏尚未接受点击。
        anchor = None
        def same_button(box):
            return box is not None and all(abs(a-b) <= 4 for a,b in zip(anchor, box))

        def stationary():
            nonlocal anchor
            box = locate()
            if anchor is None:
                anchor = box
                return box is not None
            if not same_button(box):
                anchor = None
                return False
            return True

        self.wait(stationary, label, initial=0, timeout=10,
                  confirmations=5, record=False, interval=.2)

        def target(retry=False):
            self.capture(False)
            box = locate()
            if not same_button(box):
                if retry:
                    return None
                raise PageDeviation('点击前页面已变化：'+label)
            return {'targetBox':box, 'point':safe_point(box)}

        self.input(label, locate=target)
        # 一旦原入口消失就交给下一步判定，不能在切页或加载后再补点。
        retry_at = self.active_time() + 2
        while self.active_time() < retry_at:
            self.delay(.2)
            self.capture(False)
            if not same_button(locate()):
                return
        self.input('重试'+label, locate=lambda: target(retry=True))

    def click(self, label, box, allowed, fresh=True):
        # 仅研究采集借用 ensure 回大厅时使用同一套等待与重试。
        def locate():
            if self.pages.page() not in allowed:
                return None
            if callable(box):
                return box()
            if allowed == {'list'}:
                return self.pages.ocr([895,940,135,135], '^大厅$')['box']
            if allowed in ({'detail'}, {'detail_wallpaper_hidden'}):
                return self.pages.ocr([0,990,140,65], '返回')['box']
            return box
        self.step(label, locate)


def navigate(request, folder, service):
    task = ResearchCollector({**request, 'characters':[]}, folder)
    task.s = service
    pages = task.pages = ResearchPages(service)

    task.capture(False)
    if not pages.room():
        if not pages.enter_button():
            if not pages.recycling_entry():
                if not pages.is_page('hall'):
                    task.ensure('hall', record=False)
                task.step('大厅的前哨基地', pages.outpost_entry)
            task.step('前哨基地的循环室', pages.recycling_entry)
        task.step('循环室弹窗的进入按钮', pages.enter_button)
    previous = {}
    def stable():
        nonlocal previous
        current = pages.levels() if pages.room() else {}
        matched = bool(current) and current == previous
        previous = current
        return matched
    task.wait(stable, '循环室研究等级', initial=.3, timeout=10, confirmations=1, record=False, interval=.25)
    result = {'levels': previous}
    # 返回大厅前保留最后一次确认等级的原始分辨率画面。
    try:
        (folder/'research.png').write_bytes(encode_png(service.last, compress_level=3))
    except OSError as error:
        result['screenshotWarning'] = str(error)
    try:
        task.step('循环室左下角的小房子', lambda: pages.home_button() if pages.room() else None)
        task.wait(lambda: pages.is_page('hall'), '确认已返回大厅', initial=.7, record=False, interval=.25)
    except (PageDeviation, RuntimeError) as error:
        result['returnWarning'] = f'未确认返回大厅，请检查游戏画面。{error}'
    return result
