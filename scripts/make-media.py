"""E2E용 가짜 카메라 영상(.y4m)을 만든다. MediaPipe 공개 테스트 이미지(portrait.jpg)를 쓰고,
눈 감김은 눈 부분을 피부색으로 덮고 눈꺼풀 선을 그려서 흉내 낸다.
실행: python3 scripts/make-media.py  (Pillow, ffmpeg 필요)"""
import subprocess, os
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
MEDIA = os.path.join(HERE, '..', 'tests', 'media')
PORTRAIT = os.path.join(MEDIA, 'portrait.jpg')
if not os.path.exists(PORTRAIT):  # MediaPipe 공개 테스트 이미지 (Apache 2.0)
    import urllib.request
    urllib.request.urlretrieve('https://storage.googleapis.com/mediapipe-assets/portrait.jpg', PORTRAIT)
src = Image.open(PORTRAIT).convert('RGB')

# 눈 랜드마크 (portrait.jpg 원본 좌표, MediaPipe로 한 번 측정한 값)
EYES = [((348, 178), (383, 178), 171, 179), ((430, 178), (465, 176), 170, 178)]

def closed_eyes(img):
    img = img.copy()
    d = ImageDraw.Draw(img)
    for (x1, y1), (x2, y2), top, bot in EYES:
        skin = img.getpixel(((x1 + x2) // 2, bot + 9))
        d.ellipse([x1 - 6, top - 7, x2 + 6, bot + 5], fill=skin)
        # 감은 눈꺼풀 선 (아래로 살짝 휜 곡선)
        d.arc([x1 - 2, (y1 + y2) // 2 - 6, x2 + 2, (y1 + y2) // 2 + 4], 10, 170, fill=(60, 40, 35), width=2)
    soft = img.filter(ImageFilter.GaussianBlur(1.2))
    mask = Image.new('L', img.size, 0)
    md = ImageDraw.Draw(mask)
    for (x1, _), (x2, _), top, bot in EYES:
        md.ellipse([x1 - 8, top - 9, x2 + 8, bot + 7], fill=255)
    img.paste(soft, mask=mask)
    return img

CROP = (206, 40, 606, 340)  # 얼굴 주변 400x300 → 640x480
def frame(img):
    return img.crop(CROP).resize((640, 480), Image.LANCZOS)

blank = Image.new('RGB', (640, 480), (40, 40, 45))
frames = {'open': frame(src), 'closed': frame(closed_eyes(src)), 'blank': blank}
# 고개가 떨어지는 장면: 얼굴이 화면 아래로 점점 내려간다
for i, dy in enumerate([40, 90, 150, 220]):
    im = blank.copy()
    im.paste(frames['open'], (0, dy))
    frames[f'drop{i}'] = im
for k, im in frames.items():
    im.save(os.path.join(MEDIA, f'_{k}.png'))

def video(name, seq, fps=15):
    """seq: [(프레임 이름, 초)] → tests/media/<name>.y4m"""
    lst = os.path.join(MEDIA, f'_{name}.txt')
    with open(lst, 'w') as f:
        for k, sec in seq:
            f.write(f"file '_{k}.png'\nduration {sec}\n")
        f.write(f"file '_{seq[-1][0]}.png'\n")
    out = os.path.join(MEDIA, f'{name}.y4m')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst,
                    '-vf', f'fps={fps},format=yuv420p', out], check=True)
    os.remove(lst)
    print(out)

# 크롬은 영상 끝에서 처음으로 반복 재생한다
video('open', [('open', 4)])
video('closed', [('closed', 4)])
video('blank', [('blank', 4)])
# 보정(눈 뜸) → 2초 감김 → 뜸 → 얼굴 사라짐 7초
video('scenario', [('open', 8), ('closed', 2), ('open', 4), ('blank', 7), ('open', 4)])
# 보정 → 얼굴이 아래로 내려가며(0.6초) 사라짐 2.5초 (큰 경보 3.5초 전) → 복귀
# 보정 → 얼굴만 6초 사라짐(뒤돌아봄·가림, 고개 떨어짐 아님) → 복귀. 편안 모드: 큰 경보 없이 5초에 작은 소리
video('lookaway', [('open', 8), ('blank', 6), ('open', 6)])
# 보정 → 얼굴이 18초 안 보임(차에서 내림) → 돌아옴. 편안 모드: 5초에 작은 소리 한 번, 15초부터 '자리에 없음'으로 조용
video('getout', [('open', 8), ('blank', 18), ('open', 6)])
video('headdrop', [('open', 8), ('drop0', 0.15), ('drop1', 0.15), ('drop2', 0.15), ('drop3', 0.15), ('blank', 2.5), ('open', 6)])
