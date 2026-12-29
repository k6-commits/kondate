"""食材とふだんの食事の栄養の表（src/data/nutrition/table.ts）を、国の食品成分表から作る。

使い方（openpyxl が要る。表の本体はリポジトリに入れない）:
  1. 文部科学省「日本食品標準成分表（八訂）増補2023年」のページから、第2章の本表（xlsx）を取る。
     https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html
  2. python3 -I scripts/nutrition/make_nutrition.py <本表.xlsx> src/data/nutrition/table.ts

決め方:
- 数字は、表の「可食部100gあたり」の値。たんぱく質・脂質・炭水化物は、食品の表示と同じ列（たんぱく質、脂質、炭水化物）を使う。
- 「(12.3)」「12.3†」は推定値などの印で、数字をそのまま使う。「Tr」「(0)」「-」は 0 とする。
- 重さは、値段の表（src/data/prices.ts）と同じ見当にそろえた。乾物・乾麺は、成分表の「重量変化率」。さじ・切り身などは、国立健康・栄養研究所の
  「食品番号表・重量目安表」の値。 https://www.nibn.go.jp/eiken/chosa/pdf/jyuryomeyasuhyo2009_2013ver.pdf
- 買ったままの重さで書く食材（野菜など）は、番号のうしろに w を付け、表の廃棄率（皮・芯・種）を引く。
- 表にない食品は、近い食品か、材料の割合で代える（行のうしろに書く）。
- 野菜の量は、成分表の「野菜類」（06 で始まる番号）の食べる所の重さ。いも・きのこ・海藻は入れない。干した野菜は4倍に数える。
"""
import re
import sys

import openpyxl

# 食材の id | 量（食材の unit で） | その重さ g | 食品番号*割合+… | メモ
INGREDIENTS = """
chicken_thigh | 100 | 100 | 11221
chicken_breast | 100 | 100 | 11219
chicken_tender | 100 | 100 | 11227w
chicken_drumette | 100 | 100 | 11286w
chicken_wing | 100 | 100 | 11285w
ground_chicken | 100 | 100 | 11230
pork_komagire | 100 | 100 | 11115
pork_belly | 100 | 100 | 11129
pork_loin_sliced | 100 | 100 | 11123
pork_loin_cutlet | 100 | 100 | 11123
ground_pork | 100 | 100 | 11163
ground_mixed | 100 | 100 | 11089*0.5+11163*0.5 | 牛と豚を半分ずつ
beef_komagire | 100 | 100 | 11030
beef_sliced | 100 | 100 | 11034
bacon | 100 | 100 | 11183
ham | 1 | 15 | 11176
sausage | 1 | 17 | 11186
salmon | 1 | 80 | 10134
mackerel | 1 | 80 | 10154
yellowtail | 1 | 80 | 10241
cod | 1 | 80 | 10205
saury | 1 | 130*0.65 | 10173 | 頭・わた・骨を除いて 65%
horse_mackerel | 1 | 120 | 10003w | 三枚おろし
swordfish | 1 | 80 | 10085
flounder | 1 | 80 | 10100
sawara | 1 | 80 | 10171
hokke | 1 | 300 | 10248w
tuna_sashimi | 100 | 100 | 10252
shrimp | 100 | 100 | 10415 | むいた重さ
squid | 100 | 100 | 10345w
clam | 100 | 100 | 10281w | 殻つき
octopus | 100 | 100 | 10362
shirasu | 100 | 100 | 10055
tuna_can | 1 | 70 | 10263 | 油も入れて数える
mackerel_can | 1 | 190*0.7 | 10164 | 汁を除いた身
chikuwa | 1 | 28 | 10381
kamaboko | 1 | 110 | 10379
crab_stick | 1 | 10 | 10376
egg | 1 | 50 | 12004 | 殻を除いた重さ
milk | 100 | 103 | 13003
butter | 100 | 100 | 14017
cheese_pizza | 100 | 100 | 13036 | ゴーダ
cheese_slice | 1 | 16 | 13040
parmesan | 1 | 6 | 13038
tofu_firm | 1 | 350 | 04032
tofu_silken | 1 | 350 | 04033
abura_age | 1 | 30 | 04040
atsuage | 1 | 120 | 04039
natto | 1 | 45 | 04046
konnyaku | 100 | 100 | 02003
shirataki | 100 | 100 | 02005
kimchi | 100 | 100 | 06236
kiriboshi | 100 | 100 | 06136
hijiki | 100 | 990 | 09051 | もどしてゆでると 9.9倍
harusame | 100 | 100 | 02040
koya_dofu | 1 | 16.5 | 04042
fu | 100 | 100 | 01066
canned_tomato | 100 | 100 | 06184
canned_corn | 100 | 100 | 06180
dried_wakame | 1 | 1 | 09044
nori | 1 | 3 | 09004
sesame | 1 | 9 | 05018
katsuobushi | 100 | 100 | 10092
onion | 1 | 200 | 06153w
new_onion | 1 | 200 | 06153w
carrot | 1 | 150 | 06214w
potato | 1 | 150*0.9 | 02019 | 皮を除いて、ゆでた値（生は、消化されにくいでんぷんを食物繊維に数えていて、合わない）
cabbage | 100 | 100 | 06061w
chinese_cabbage | 100 | 100 | 06233w
daikon | 100 | 100 | 06134w
turnip | 1 | 100 | 06038w
spinach | 100 | 100 | 06267w
komatsuna | 100 | 100 | 06086w
bok_choy | 100 | 100 | 06160w
shungiku | 100 | 100 | 06099w
mizuna | 100 | 100 | 06072w
lettuce | 100 | 100 | 06312w
bean_sprouts | 100 | 100 | 06291w
pea_shoots | 100 | 100 | 06329
green_onion | 100 | 100*0.8 | 06226 | 青い所も使うので、捨てるのは2割
scallion | 100 | 100 | 06228w
chinese_chives | 100 | 100 | 06207w
cucumber | 1 | 100 | 06065w
tomato | 1 | 150 | 06182w
cherry_tomato | 1 | 15 | 06183w
eggplant | 1 | 80 | 06191w
green_pepper | 1 | 32 | 06245w
paprika | 1 | 150 | 06247w
bitter_melon | 1 | 250 | 06205w
zucchini | 1 | 180 | 06116w
okra | 1 | 10 | 06032w
green_beans | 100 | 100 | 06010w
snap_peas | 100 | 100 | 06022w
asparagus | 100 | 100 | 06007w
broccoli | 100 | 100*0.8 | 06263 | 茎も使うので、捨てるのは2割
pumpkin | 100 | 100 | 06048w
corn | 1 | 300 | 06175w
edamame | 100 | 100 | 06015w
sweet_potato | 100 | 100 | 02045w
taro | 100 | 100 | 02010w
nagaimo | 100 | 100 | 02023w
burdock | 100 | 100 | 06084w
lotus_root | 100 | 100 | 06317w
bamboo_shoot | 100 | 100 | 06151
shiso | 1 | 1 | 06095
mitsuba | 100 | 100 | 06278w
myoga | 1 | 18 | 06280w
nanohana | 100 | 100 | 06201
garlic | 1 | 5 | 06223 | おろし・みじん切り
ginger | 1 | 6 | 06103 | おろし・みじん切り
avocado | 1 | 170 | 07006w
lemon | 1 | 120*0.3 | 07156 | しぼり汁（実の 30%）
shimeji | 100 | 100 | 08016w
enoki | 100 | 100 | 08001w
shiitake | 1 | 17 | 08039w
maitake | 100 | 100 | 08028w
eringi | 100 | 100 | 08025w
rice | 100 | 100 | 01083
udon | 1 | 200 | 01039
chuka_men | 1 | 160 | 01047*0.6875+17108*0.3125 | 生めん 110g と、付いているたれ 50g
yakisoba_men | 1 | 159 | 01049*0.9434+17144*0.0566 | 蒸しめん 150g と、粉のソース 9g
pasta | 100 | 100 | 01063
somen | 100 | 270 | 01044 | ゆでると約2.7倍（塩は湯に出る）
soba | 100 | 260 | 01130 | ゆでると約2.6倍
bread | 1 | 60 | 01026 | 6枚切り
gyoza_skin | 1 | 6 | 01074
harumaki_skin | 1 | 13 | 01179
soy_sauce | 1 | 18 | 17007
miso | 1 | 18 | 17045
sugar | 1 | 9 | 03003
salt | 1 | 6 | 17012
pepper | 1 | 2 | 17065
mirin | 1 | 18 | 16025
sake | 1 | 15 | 17138
vinegar | 1 | 15 | 17015
salad_oil | 1 | 12 | 14006
sesame_oil | 1 | 12 | 14002
olive_oil | 1 | 12 | 14001
mayonnaise | 1 | 12 | 17042
ketchup | 1 | 17 | 17036
sauce | 1 | 17 | 17002
ponzu | 1 | 17 | 17137
mentsuyu | 1 | 17.4 | 17030 | 3倍濃縮
dashi | 100 | 100 | 17021
chicken_stock | 1 | 3 | 17093
consomme | 1 | 3 | 17027
oyster_sauce | 1 | 18 | 17031
doubanjiang | 1 | 6 | 17004
tianmianjiang | 1 | 18 | 17106
yakiniku_tare | 1 | 18 | 17113
dressing | 1 | 17 | 17116
nampla | 1 | 6 | 17107
curry_powder | 1 | 2 | 17061
flour | 1 | 9 | 01015
katakuriko | 1 | 9 | 02034
panko | 1 | 3 | 01079
curry_roux | 100 | 100 | 17051
stew_roux | 100 | 100 | 17052 | 表にないので、ハヤシルウで代える
okonomiyaki_flour | 100 | 100 | 01146
frozen_gyoza | 1 | 23 | 18002
frozen_udon | 1 | 200 | 01039
frozen_karaage | 100 | 100 | 18054
frozen_mixed_veg | 100 | 100 | 06382
deli_karaage | 100 | 100 | 11289
deli_potato_salad | 100 | 100 | 02019*0.6+17042*0.15+06065*0.08+06214*0.06+11176*0.06+06153*0.05 | 材料の割合から
deli_croquette | 1 | 75 | 18018
retort_curry | 1 | 200 | 18001
pasta_sauce | 1 | 130 | 17033
fresh_cream | 100 | 105 | 13014
mozzarella | 100 | 100 | 13056
plain_yogurt | 100 | 100 | 13025
basil | 100 | 100 | 06238w
cilantro | 100 | 100 | 06385w
seafood_mix | 100 | 100 | 10415*0.35+10417*0.35+10283*0.3 | えび・いか・あさり
coconut_milk | 100 | 102 | 07158
mixed_beans | 100 | 100 | 04066*0.34+04008*0.33+04013*0.33 | ひよこ豆・いんげん豆・青えんどう
peanuts | 100 | 100 | 05036
rice_noodle | 100 | 100 | 01115
rice_paper | 1 | 10 | 01169
tortilla | 1 | 40 | 01015*0.62+14022*0.085+17012*0.012 | 表にないので、粉・油・塩の割合から
green_curry_paste | 100 | 100 | 17004 | 表にないので、トウバンジャンで代える
tom_yum_paste | 100 | 100 | 17004*0.7+14006*0.2+03003*0.1 | 表にないので、割合から
gochujang | 1 | 18 | 17106 | 表にないので、テンメンジャンで代える
sweet_chili_sauce | 1 | 18 | 03003*0.45+17015*0.2+17012*0.03+17005*0.05 | 表にないので、割合から
red_chili | 1 | 0.5 | 06172
chili_powder | 1 | 2 | 17072
soy_milk | 100 | 103 | 04052
banana | 1 | 150 | 07107w
roll_bread | 1 | 30 | 01034
rice_flour_bread | 1 | 60 | 01159
granola | 100 | 100 | 01004*0.62+03003*0.16+14006*0.13+07117*0.08+17012*0.004 | 表にないので、割合から
strawberry_jam | 1 | 21 | 07013
frozen_mini_hamburg | 1 | 25 | 18050
frozen_bento_side | 1 | 25 | 18018
"""

# 夕食のほかに食べる物（自分で選んで、食べた量に足す）。id | 1人前の中身（食品番号:g）
QUICK = """
rice | 01088:100 | ごはん（炊いた物）100g
onigiri | 01111:200+10139:20+09004:2 | おにぎり2個（鮭）
sandwich | 01175:70+12004:40+17042:12+11176:20+06312:15+14017:4 | 三角のサンド1袋
ramen | 01048:230+17142:36+11195:30+12004:25+06291:40+06226:10 | しょうゆラーメン1杯（汁も）
donburi | 01088:250+18031:150 | 牛丼の並
curry | 01088:250+18001:200 | カレーライス1皿
burger | 01213:55+18050:70+13040:15+17036:12+06312:10 | チーズバーガー1個
salad | 06312:60+06182:50+06065:30+06180:15+12004:25+17116:17 | サラダ1皿
udon | 01039:230+17030:35+04040:20+06226:10 | きつねうどん1杯（汁も）
pasta | 01064:220+17033:130 | ミートソース1皿
set_meal | 01088:200+11115:100+06153:40+14006:8+17007:14+16025:9+06061:50+17045:12+04032:30+17021:150+06134:40 | 定食（しょうが焼き・みそ汁）
bento | 01088:180+18054:75+12018:40+06263:20+06183:15 | お弁当1個
toast | 01174:55+14017:8+07013:14 | トースト1枚（バター・ジャム）
rice_set | 01088:150+04046:45+17045:12+17021:150+04033:40+09044:1 | ごはん・納豆・みそ汁
cereal | 01137:40+13003:200 | コーンフレークと牛乳
yogurt | 13025:120+07013:14 | ヨーグルト
banana | 07107:90 | バナナ1本
fruit | 07148:150 | くだもの（りんご半分）
milk | 13003:206 | 牛乳1杯
latte | 16045:80+13003:120 | カフェオレ1杯
beer | 16006:353 | ビール1缶（350ml）
chocolate | 15116:25 | チョコ（板の半分）
cake | 15170:110 | ショートケーキ1個
icecream | 13043:90 | アイス1個
cookie | 15098:30 | クッキー3枚
nuts | 05040:25 | ナッツひとつかみ
"""

FIELDS = ['kcal', 'protein', 'fat', 'carb', 'fiber', 'salt']
COLUMNS = {'kcal': 6, 'protein': 9, 'fat': 12, 'carb': 20, 'fiber': 18, 'salt': 60, 'waste': 4}
DRIED_VEG = {'06136': 4}  # 切り干し大根は、もどすと約4倍


def number(text):
    t = str(text if text is not None else '').strip().strip('()†')
    return 0.0 if t in ('', '-', 'Tr') else float(t)


def load(path):
    ws = openpyxl.load_workbook(path, read_only=True, data_only=True)['表全体']
    foods = {}
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        if i < 12 or not row[1]:
            continue
        no = str(row[1]).strip()
        foods[no] = {k: number(row[c]) for k, c in COLUMNS.items()}
        foods[no]['name'] = re.sub(r'\s+', ' ', str(row[3])).strip()
    return foods


def weight(expr):
    g = 1.0
    for part in expr.split('*'):
        g *= float(part)
    return g


def total(foods, parts):
    """parts：(番号, g, 廃棄率を引くか) の並び → 栄養の合計と、野菜の g。"""
    out = dict.fromkeys(FIELDS, 0.0)
    veg = 0.0
    for no, grams, peel in parts:
        food = foods[no]
        g = grams * (1 - food['waste'] / 100) if peel else grams
        for f in FIELDS:
            out[f] += food[f] * g / 100
        if no.startswith('06'):
            veg += g * DRIED_VEG.get(no, 1)
    out['veg'] = veg
    return out


def short(x, digits):
    s = f'{x:.{digits}f}'
    return s.rstrip('0').rstrip('.') if '.' in s else s


def values(t):
    return ', '.join([short(t['kcal'], 1), short(t['protein'], 2), short(t['fat'], 2), short(t['carb'], 2),
                      short(t['fiber'], 2), short(t['salt'], 3), short(t['veg'], 1)])


def main():
    foods = load(sys.argv[1])
    lines = [
        "import type { Nutrition } from '../../engine/types';",
        '',
        '// このファイルは scripts/nutrition/make_nutrition.py が作る。手で直さない（直すときは、もとの表をスクリプトで直して作り直す）。',
        '// 出典：文部科学省「日本食品標準成分表（八訂）増補2023年」 https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html',
        '// 行のうしろの番号は、成分表の食品番号。w は、買ったままの重さから皮や芯（廃棄率）を引いた印。',
        '',
        '/** 量, kcal, たんぱく質 g, 脂質 g, 炭水化物 g, 食物繊維 g, 食塩 g, 野菜 g */',
        'const n = (per: number, kcal: number, protein: number, fat: number, carb: number, fiber: number, salt: number, veg: number): Nutrition => (',
        '  { per, kcal, protein, fat, carb, fiber, salt, veg }',
        ');',
        '',
        '/** 食材の id → per（食材の unit での量）あたりの栄養。 */',
        'export const NUTRITION: Readonly<Record<string, Nutrition>> = {',
    ]
    count = 0
    for row in INGREDIENTS.strip().splitlines():
        cells = [c.strip() for c in row.split('|')]
        iid, per, grams, spec = cells[:4]
        note = cells[4] if len(cells) > 4 else ''
        parts = []
        for piece in spec.split('+'):
            m = re.fullmatch(r'(\d{5})(w?)(?:\*([\d.]+))?', piece)
            if not m or m[1] not in foods:
                sys.exit(f'{iid}: 食品番号 {piece} が表にない')
            parts.append((m[1], weight(grams) * float(m[3] or 1), bool(m[2])))
        t = total(foods, parts)
        about = f'{note}。' if note else ''
        lines.append(f'  {iid}: n({per}, {values(t)}), // {about}{spec}')
        count += 1
    lines += ['};', '', '/** 夕食のほかに食べる物の、1人前の栄養（ふつうの量の見当）。 */',
              'export const QUICK_NUTRITION = {']
    for row in QUICK.strip().splitlines():
        qid, spec, note = [c.strip() for c in row.split('|')]
        parts = []
        for piece in spec.split('+'):
            no, g = piece.split(':')
            if no not in foods:
                sys.exit(f'{qid}: 食品番号 {no} が表にない')
            if float(g):
                parts.append((no, float(g), False))
        lines.append(f'  {qid}: n(1, {values(total(foods, parts))}), // {note}。' + '+'.join(f'{a} {short(b, 1)}g' for a, b, _ in parts))
    lines += ['} as const;', '']
    with open(sys.argv[2], 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    print(f'{count} ingredients')


if __name__ == '__main__':
    main()
