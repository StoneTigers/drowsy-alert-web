// 화면 문구 (한국어 / 일본어). 판정 로직 없음.
// 언어 고르는 순서: 주소의 ?lang= → 사람이 버튼으로 고른 값(localStorage) → 브라우저 언어가 일본어면 일본어 → 그 외 한국어.

export type Lang = 'ko' | 'ja';
export const LANGS: readonly Lang[] = ['ko', 'ja'];

const ko = {
  'doc.title': '깨어있개 · 졸음 감지',
  'lang.switch': '日本語',
  'lang.switchAria': '日本語で表示',
  'app.name': '깨어있개',
  'start.lead': '카메라로 눈을 보고, 눈이 감기거나 고개가 떨어지면 소리로 깨워 드려요.',
  'start.warnStrong': '안전장치가 아니에요.',
  'start.warnRest': '재미로 쓰는 보조 도구예요. 졸리면 반드시 차를 세우고 쉬세요.',
  'start.tip1': '휴대폰은 거치대에 세우고, 전면 카메라가 얼굴 정면을 보게 해 주세요.',
  'start.tip2': '영상은 이 기기 안에서만 처리되고 어디로도 보내지 않아요.',
  'start.tip3': '선글라스, 눈을 가리는 안경, 안경에 빛이 반사될 때, 아주 어두운 곳에서는 눈 감김을 못 잡을 수 있어요.',
  'start.tip4': '아이폰은 무음 모드면 소리가 안 날 수 있고, 진동은 지원되지 않아요.',
  'start.sensitivity': '민감도',
  'sens.high': '민감 (잘 울림)',
  'sens.normal': '보통',
  'sens.low': '둔감 (덜 울림)',
  'btn.start': '시작',
  'btn.starting': '준비 중...',
  'btn.sound': '소리 테스트',
  'calib.title': '눈 크기 맞추는 중',
  'calib.msg': '정면을 보고 평소처럼 눈을 뜨고 계세요.',
  'calib.no-face': '얼굴이 잘 안 보여요. 카메라 정면에 얼굴이 보이게 해 주세요.',
  'calib.eyes-closed': '눈이 감긴 것 같아요. 평소처럼 눈을 뜨고 다시 해 주세요.',
  'calib.too-few': '측정이 부족해요. 다시 해 주세요.',
  'status.normal': '정상',
  'status.normal.sub': '눈을 잘 뜨고 있어요',
  'status.noeyes': '눈이 잘 안 보여요',
  'status.noeyes.sub': '선글라스를 벗으면 더 잘 살필 수 있어요. 지금은 고개로 살펴요',
  'status.nod': '고개가 기울었어요',
  'status.nod.sub': '고개를 바로 들고 앞을 보세요',
  'status.halfclosed': '눈이 반쯤 감겨 있어요',
  'status.halfclosed.sub': '졸리면 안전한 곳에서 쉬어 가세요',
  'status.caution': '주의',
  'status.caution.sub': '눈이 감기고 있어요',
  'status.noface': '얼굴이 안 보여요',
  'status.noface.sub': '카메라 각도와 조명을 확인해 주세요',
  'status.headdrop': '고개가 떨어졌어요',
  'status.headdrop.sub': '고개를 들어 주세요',
  'status.alarm': '일어나세요!',
  'status.alarm.sub': '',
  'alarm.eyes': '눈이 자꾸 감겨요',
  'alarm.nod': '고개가 떨어졌어요',
  'alarm.face': '얼굴이 3.5초 넘게 안 보여요',
  'meter.aria': '눈 뜬 정도',
  'meter.line': '감김 기준',
  'tilt.none': '고개 기울기 -',
  'tilt.value': '고개 기울기 {deg}° ({limit}° 넘게 1초면 알림)',
  'btn.recal': '다시 보정',
  'btn.stop': '정지',
  'break.title': '졸음이 쌓이고 있어요',
  'break.blinks': '느린 깜빡임이 자주 보여요. 안전한 곳에서 쉬어 가세요.',
  'break.nods': '고개가 꾸벅꾸벅 떨어지고 있어요. 안전한 곳에서 쉬어 가세요.',
  'btn.ok': '확인',
  'recal.title': '카메라 각도가 바뀐 것 같아요',
  'recal.body': '고개가 계속 많이 기울어진 것으로 보여요. 폰이 움직였다면 다시 보정해 주세요.',
  'btn.keep': '그대로 두기',
  'paused': '화면을 벗어나서 감시를 멈췄어요. 앱이 화면에 있어야 감시돼요.',
  'btn.export': '측정값 내보내기',
  'version': '버전 {v}',
  'err.permission': '카메라 권한이 필요해요. 주소창의 카메라 아이콘에서 허용해 주세요.',
  'err.notFound': '카메라를 찾을 수 없어요.',
  'err.unsupported': '이 브라우저는 카메라를 지원하지 않거나, https 주소가 아니에요.',
  'err.failed': '시작하지 못했어요: {msg}',
} as const;

export type Key = keyof typeof ko;

const ja: Record<Key, string> = {
  'doc.title': 'めざまし犬 · 居眠り検知',
  'lang.switch': '한국어',
  'lang.switchAria': '한국어로 보기',
  'app.name': 'めざまし犬',
  'start.lead': 'カメラで目を見守り、目が閉じたり頭が下がったりしたら音で起こします。',
  'start.warnStrong': '安全装置ではありません。',
  'start.warnRest': '楽しむための補助ツールです。眠くなったら必ず車を停めて休んでください。',
  'start.tip1': 'スマホはホルダーに立てて、前面カメラが顔の正面を向くようにしてください。',
  'start.tip2': '映像はこの端末の中だけで処理され、どこにも送信されません。',
  'start.tip3': 'サングラスや目が隠れるメガネ、メガネに光が反射しているとき、とても暗い場所では、目の閉じを検知できないことがあります。',
  'start.tip4': 'iPhoneはマナーモードだと音が鳴らないことがあり、バイブには対応していません。',
  'start.sensitivity': '感度',
  'sens.high': '高め（鳴りやすい）',
  'sens.normal': '標準',
  'sens.low': '低め（鳴りにくい）',
  'btn.start': 'スタート',
  'btn.starting': '準備中...',
  'btn.sound': '音のテスト',
  'calib.title': '目の大きさを測っています',
  'calib.msg': '正面を向いて、いつも通り目を開けていてください。',
  'calib.no-face': '顔がよく見えません。カメラの正面に顔が映るようにしてください。',
  'calib.eyes-closed': '目が閉じているようです。いつも通り目を開けて、もう一度お試しください。',
  'calib.too-few': '測定が足りません。もう一度お試しください。',
  'status.normal': '正常',
  'status.normal.sub': 'しっかり目が開いています',
  'status.noeyes': '目がよく見えません',
  'status.noeyes.sub': 'サングラスを外すと、よりしっかり見守れます。今は頭の動きで見守っています',
  'status.nod': '頭が傾いています',
  'status.nod.sub': '頭をまっすぐ起こして前を見てください',
  'status.halfclosed': '目が半分閉じています',
  'status.halfclosed.sub': '眠いときは安全な場所で休んでください',
  'status.caution': '注意',
  'status.caution.sub': '目が閉じかけています',
  'status.noface': '顔が見えません',
  'status.noface.sub': 'カメラの角度と明るさを確認してください',
  'status.headdrop': '頭が下がりました',
  'status.headdrop.sub': '頭を上げてください',
  'status.alarm': '起きて！',
  'status.alarm.sub': '',
  'alarm.eyes': '何度も目が閉じています',
  'alarm.nod': '頭が下がりました',
  'alarm.face': '3.5秒以上、顔が見えません',
  'meter.aria': '目の開き具合',
  'meter.line': '目を閉じたと判定する位置',
  'tilt.none': '頭の傾き -',
  'tilt.value': '頭の傾き {deg}°（{limit}°を超えて1秒続くとお知らせ）',
  'btn.recal': '測り直す',
  'btn.stop': '停止',
  'break.title': '眠気がたまってきています',
  'break.blinks': 'ゆっくりしたまばたきが増えています。安全な場所で休んでください。',
  'break.nods': '頭がこくりこくりと下がっています。安全な場所で休んでください。',
  'btn.ok': 'OK',
  'recal.title': 'カメラが動いたようです',
  'recal.body': '頭がずっと大きく傾いているように見えます。スマホが動いた場合は、測り直してください。',
  'btn.keep': 'このままにする',
  'paused': '画面から離れたので見守りを止めました。アプリが画面に表示されているときだけ見守ります。',
  'btn.export': '測定値を書き出す',
  'version': 'バージョン {v}',
  'err.permission': 'カメラの許可が必要です。アドレスバーのカメラアイコンから許可してください。',
  'err.notFound': 'カメラが見つかりません。',
  'err.unsupported': 'このブラウザはカメラに対応していないか、https のアドレスではありません。',
  'err.failed': '開始できませんでした: {msg}',
};

export const DICT: Record<Lang, Record<Key, string>> = { ko, ja };

const isLang = (v: string | null | undefined): v is Lang => v === 'ko' || v === 'ja';

/** 순수 함수: 어떤 언어로 보여 줄지 */
export function detectLang(query: string | null, stored: string | null, browserLangs: readonly string[]): Lang {
  if (isLang(query)) return query;
  if (isLang(stored)) return stored;
  return browserLangs.some((l) => l.toLowerCase().startsWith('ja')) ? 'ja' : 'ko';
}

let lang: Lang = 'ko';
const listeners: (() => void)[] = [];

export const getLang = () => lang;

export function t(key: Key, vars: Record<string, string | number> = {}): string {
  return DICT[lang][key].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}

/** 화면에 언어를 적용한다. data-i18n(글자), data-i18n-aria(aria-label), data-i18n-title(title) */
export function applyLang(l: Lang) {
  lang = l;
  document.documentElement.lang = l;
  document.title = t('doc.title');
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n as Key)));
  document
    .querySelectorAll<HTMLElement>('[data-i18n-aria]')
    .forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria as Key)));
  document
    .querySelectorAll<HTMLElement>('[data-i18n-title]')
    .forEach((el) => (el.title = t(el.dataset.i18nTitle as Key)));
  listeners.forEach((f) => f());
}

export function onLangChange(f: () => void) {
  listeners.push(f);
}
