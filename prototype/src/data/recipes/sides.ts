// 副菜・汁物・ラク日の料理の作り方（dishes.ts の SIDES・SOUPS・RAKU）。書き方の決まりは format.ts。
import type { RecipeTable } from './format';
import { MENTSUYU, POTATO, SAND } from './tips';

/** みその香りを残すひとこと。 */
const MISO = 'みそを入れたら、煮立てない。';

export const SIDE_DISHES: RecipeTable = {
  spinach_ohitashi: [
    ['鍋に湯をわかし、ほうれん草を根元から入れて、1分ゆでる', 'spinach', { min: 1 }],
    ['水にとって冷まし、水気をしぼって、4cmに切る'],
    ['だし汁としょうゆであえて、かつお節をのせる', 'dashi soy_sauce katsuobushi'],
  ],
  ingen_goma_ae: [
    ['さやいんげんの両端を切り、3分ゆでて、4cmに切る', 'green_beans', { min: 3 }],
    ['ごまをすり、しょうゆと砂糖をまぜる', 'sesame soy_sauce sugar'],
    ['いんげんを加えて、あえる'],
  ],
  kinpira_gobo: [
    ['ごぼうとにんじんを、細切りにする', 'burdock carrot', { tip: 'ごぼうは、切ったら水にさらし、水気をよくきる。' }],
    ['フライパンにごま油を熱し、ごぼうとにんじんを、中火で4分炒める', 'sesame_oil', { min: 4 }],
    ['砂糖、みりん、しょうゆを入れ、汁気がなくなるまで炒める', 'sugar mirin soy_sauce'],
    ['ごまをふる', 'sesame'],
  ],
  hijiki_ni: [
    ['ひじきを水に15分つけてもどし、水気をきる', 'hijiki', { min: 15 }],
    ['にんじんと油揚げを、細切りにする', 'carrot abura_age', { tip: '油揚げに熱湯をかけると、油っぽさが取れる。' }],
    ['鍋に油を熱し、にんじん、ひじき、油揚げを、中火で2分炒める', 'salad_oil', { min: 2 }],
    ['だし汁、砂糖、みりん、しょうゆを入れ、汁気が少なくなるまで8分煮る', 'dashi sugar mirin soy_sauce', { min: 8 }],
  ],
  kiriboshi_ni: [
    ['切り干し大根を洗い、水に10分つけてもどして、水気をしぼる', 'kiriboshi', { min: 10 }],
    ['にんじんと油揚げを、細切りにする', 'carrot abura_age', { tip: '油揚げに熱湯をかけると、油っぽさが取れる。' }],
    ['鍋に油を熱し、切り干し大根、にんじん、油揚げを、中火で2分炒める', 'salad_oil', { min: 2 }],
    ['だし汁、砂糖、みりん、しょうゆを入れ、汁気が少なくなるまで10分煮る', 'dashi sugar mirin soy_sauce', { min: 10 }],
  ],
  potato_salad: [
    ['じゃがいもはひと口大、にんじんは薄いいちょう切りにし、やわらかくなるまで12分ゆでる', 'potato carrot', { min: 12, tip: POTATO }],
    ['きゅうりは薄切りにして塩をふり、しんなりしたら水気をしぼる', 'cucumber salt'],
    ['ハムを、食べやすく切る', 'ham'],
    ['湯をきってじゃがいもをつぶし、にんじんとまぜて、粗熱を取る'],
    ['きゅうり、ハム、マヨネーズ、こしょうを加えて、あえる', 'mayonnaise pepper'],
  ],
  cabbage_shiomomi: [
    ['キャベツを、細めのざく切りにする', 'cabbage'],
    ['塩をふってもみ、3分おく', 'salt', { min: 3 }],
    ['水気をしぼり、ごま油であえる', 'sesame_oil'],
  ],
  moyashi_namul: [
    ['もやしを1分ゆでて、水気をしっかりきる', 'bean_sprouts', { min: 1, tip: '電子レンジ（600W）なら、ラップをかけて2分。' }],
    ['にんにく、塩、ごま油であえる', 'garlic salt sesame_oil'],
    ['ごまをふる', 'sesame'],
  ],
  kyuri_wakame_sunomono: [
    ['わかめを水でもどし、水気をしぼる', 'dried_wakame'],
    ['きゅうりは薄切りにして塩をふり、しんなりしたら水気をしぼる', 'cucumber salt'],
    ['酢と砂糖をまぜ、きゅうりとわかめをあえる', 'vinegar sugar'],
  ],
  tamagoyaki: [
    ['卵をとき、だし汁、砂糖、塩をまぜる', 'egg dashi sugar salt'],
    ['卵焼き器に油をひいて中火で熱し、卵の3分の1を流す', 'salad_oil'],
    ['表面がかたまりかけたら、奥から手前に巻く'],
    ['残りの卵も2回に分けて流し、同じように巻く', '', { tip: '1回ごとに、油を薄くひく。' }],
    ['中まで火が通ったら、粗熱を取って切る'],
  ],
  kabocha_nimono: [
    ['かぼちゃの種とわたを取り、4cm角に切る', 'pumpkin', { tip: 'かたいときは、電子レンジ（600W）で2分温めると切りやすい。' }],
    ['鍋に皮を下にして並べ、だし汁、砂糖、みりんを入れて煮立てる', 'dashi sugar mirin'],
    ['しょうゆを加え、落としぶたをして、弱めの中火で12分煮る', 'soy_sauce', { min: 12 }],
    ['竹串がすっと通ったら火を止め、そのまま少しおいて味をしみ込ませる'],
  ],
  green_salad: [
    ['レタスを食べやすくちぎり、水にさらして、水気をしっかりきる', 'lettuce'],
    ['トマトはくし形、きゅうりは薄切りにする', 'tomato cucumber'],
    ['盛り合わせて、ドレッシングをかける', 'dressing'],
  ],
  broccoli_okaka: [
    ['ブロッコリーを小房に分けて2分ゆで、湯をきる', 'broccoli', { min: 2 }],
    ['しょうゆとかつお節であえる', 'soy_sauce katsuobushi'],
  ],
  komatsuna_nibitashi: [
    ['小松菜は4cmに切り、油揚げは細切りにする', 'komatsuna abura_age'],
    ['鍋にだし汁、しょうゆ、みりん、油揚げを入れて煮立てる', 'dashi soy_sauce mirin'],
    ['小松菜の茎、葉の順に入れて、3分煮る', '', { min: 3 }],
  ],
  yaki_nasu: [
    ['なすのヘタのまわりに浅く切り目を入れ、皮にも縦に数本、切り目を入れる', 'eggplant'],
    ['魚焼きグリルの強火で、ときどき回しながら10分、皮が黒くなるまで焼く', '', { min: 10, tip: 'フライパンなら、ふたをして、転がしながら焼く。' }],
    ['竹串を使って皮をむき、食べやすく切る', '', { tip: 'とても熱いので、少し冷ましてからむく。' }],
    ['しょうがとかつお節をのせて、しょうゆをかける', 'ginger katsuobushi soy_sauce'],
  ],
  satoimo_nikorogashi: [
    ['里芋の皮をむいて、食べやすい大きさに切る', 'taro', { tip: '冷凍の里芋なら、そのまま使える。' }],
    ['里芋を水から5分ゆでて、ぬめりを洗い流す', '', { min: 5 }],
    ['鍋に里芋、だし汁、砂糖、みりんを入れ、落としぶたをして、中火で8分煮る', 'dashi sugar mirin', { min: 8 }],
    ['しょうゆを加え、鍋をゆすりながら、汁気がなくなるまで5分煮からめる', 'soy_sauce', { min: 5 }],
  ],
  coleslaw: [
    ['キャベツとにんじんをせん切りにし、塩をふって5分おく', 'cabbage carrot salt', { min: 5 }],
    ['水気をしっかりしぼる'],
    ['コーン、マヨネーズ、酢、砂糖を加えて、あえる', 'canned_corn mayonnaise vinegar sugar'],
  ],
  sasami_kyuri_goma: [
    ['鍋に湯をわかし、鶏ささみを弱めの中火で8分ゆでて、中まで火を通す', 'chicken_tender', { min: 8 }],
    ['きゅうりを細切りにする', 'cucumber'],
    ['ささみの粗熱を取って、手でほぐす', '', { tip: '中が赤ければ、もう少しゆでる。' }],
    ['ごま、しょうゆ、砂糖、酢をまぜ、ささみときゅうりをあえる', 'sesame soy_sauce sugar vinegar'],
  ],
  deli_potato_salad_side: [['惣菜のポテトサラダを、器に盛る', 'deli_potato_salad', { tip: '食べるまで、冷蔵庫に入れておく。' }]],
  edamame_shioyude: [
    ['枝豆のさやの端を切り、塩の半分でもむ', 'edamame salt*0.5'],
    ['たっぷりの湯で、4分ゆでる', '', { min: 4 }],
    ['ざるにあげて、残りの塩をふる', 'salt*0.5', { kidTip: '幼児の分は、さやから出して、小さく刻むかつぶす。' }],
  ],
  tataki_kyuri: [
    ['きゅうりをめん棒でたたき、食べやすく割る', 'cucumber'],
    ['塩をふって3分おき、水気をきる', 'salt', { min: 3 }],
    ['にんにく、ごま油、ごまであえる', 'garlic sesame_oil sesame'],
  ],
  harusame_salad: [
    ['春雨を袋の時間どおりにゆでて水で冷やし、食べやすく切る', 'harusame'],
    ['きゅうり、ハム、にんじんを、細切りにする', 'cucumber ham carrot'],
    ['酢、砂糖、しょうゆ、ごま油をまぜる', 'vinegar sugar soy_sauce sesame_oil'],
    ['水気をきった春雨と具を、あえる'],
  ],
  tomato_marinade: [
    ['玉ねぎは薄切りにして水にさらし、水気をしぼる', 'onion'],
    ['トマトを、ひと口大に切る', 'tomato'],
    ['オリーブオイル、酢、砂糖、塩をまぜ、トマトと玉ねぎをあえる', 'olive_oil vinegar sugar salt', { tip: '冷蔵庫で少し冷やすと、味がなじむ。' }],
  ],
  hakusai_asazuke: [
    ['白菜を、2cm幅に切る', 'chinese_cabbage'],
    ['ポリ袋に入れて塩をもみ込み、3分おく', 'salt', { min: 3 }],
    ['水気をしぼり、かつお節をかける', 'katsuobushi'],
  ],
  daigaku_imo: [
    ['さつまいもを乱切りにして、水に5分さらし、水気をふく', 'sweet_potato', { min: 5 }],
    ['フライパンに油を熱し、弱めの中火で、返しながら10分、竹串が通るまで焼く', 'salad_oil', { min: 10 }],
    ['火を止めて余分な油をふき取り、砂糖と水を入れて中火にかけ、とろりとするまで煮からめる', 'sugar', { water: 10 }],
    ['ごまをふる', 'sesame', { tip: 'とても熱いので、少し冷ましてから食べる。' }],
  ],
};

export const SOUP_DISHES: RecipeTable = {
  miso_tofu_wakame: [
    ['絹ごし豆腐はさいの目、長ねぎは小口切りにする', 'tofu_silken green_onion'],
    ['鍋でだし汁を温め、豆腐とわかめを入れて、2分煮る', 'dashi dried_wakame', { min: 2 }],
    ['火を弱めて、みそをとき入れる', 'miso', { tip: MISO }],
    ['長ねぎを入れて、火を止める'],
  ],
  miso_daikon_age: [
    ['大根と油揚げを、細切りにする', 'daikon abura_age'],
    ['鍋にだし汁と大根を入れて、中火で6分煮る', 'dashi', { min: 6 }],
    ['油揚げを加えて、1分煮る', '', { min: 1 }],
    ['火を弱めて、みそをとき入れる', 'miso', { tip: MISO }],
  ],
  tonjiru: [
    ['大根とにんじんはいちょう切り、ごぼうはささがき、長ねぎは小口切りにする', 'daikon carrot burdock green_onion'],
    ['こんにゃくは小さくちぎって下ゆでし、豚バラ薄切り肉は3cm幅に切る', 'konnyaku pork_belly', { kidTip: '幼児の分は、こんにゃくを入れないか、1cmより小さく切る。' }],
    ['鍋にごま油を熱し、豚肉を中火で、色が変わるまで炒める', 'sesame_oil'],
    ['大根、にんじん、ごぼう、こんにゃくを加えて、2分炒める', '', { min: 2 }],
    ['だし汁を入れ、わいたらアクを取り、弱めの中火で12分煮る', 'dashi', { min: 12 }],
    ['火を弱めて、みそをとき入れ、長ねぎを入れる', 'miso', { tip: MISO }],
  ],
  kenchinjiru: [
    ['大根とにんじんはいちょう切り、ごぼうはささがき、里芋はひと口大に切る', 'daikon carrot burdock taro'],
    ['鍋にごま油を熱し、木綿豆腐をくずしながら、中火で2分炒める', 'sesame_oil tofu_firm', { min: 2 }],
    ['野菜を加えて、2分炒める', '', { min: 2 }],
    ['だし汁を入れ、わいたらアクを取り、弱めの中火で12分煮る', 'dashi', { min: 12 }],
    ['しょうゆと塩で、味をつける', 'soy_sauce salt'],
  ],
  kakitama_jiru: [
    ['小ねぎは小口切りにし、卵はといておく', 'scallion egg'],
    ['鍋でだし汁を煮立て、しょうゆと塩で味をつける', 'dashi soy_sauce salt'],
    ['片栗粉を水でといて入れ、まぜながら1分煮て、とろみをつける', 'katakuriko', { min: 1 }],
    ['卵を細く回し入れ、ふんわりかたまったら火を止める'],
    ['器に盛って、小ねぎをちらす'],
  ],
  asari_miso: [
    ['あさりの殻をこすり合わせて洗う', 'clam', { tip: SAND }],
    ['鍋に水とあさりを入れて中火にかけ、貝の口が開いたら、さらに2分煮る', '', { min: 2, water: 170, tip: '口が開かない貝は、食べずに捨てる。' }],
    ['アクを取り、火を弱めて、みそをとき入れる', 'miso', { tip: MISO }],
    ['小口切りの小ねぎをちらす', 'scallion'],
  ],
  corn_soup: [
    ['玉ねぎを薄切りにする', 'onion'],
    ['鍋にバターをとかし、玉ねぎを弱火で4分、しんなりするまで炒める', 'butter', { min: 4 }],
    ['コーン、水、コンソメを入れて、5分煮る', 'canned_corn consomme', { min: 5, water: 60 }],
    ['牛乳を加えて温め、塩で味をととのえる', 'milk salt', { tip: '煮立てると、牛乳が分離しやすい。' }],
  ],
  minestrone: [
    ['玉ねぎ、にんじん、キャベツ、じゃがいも、ベーコンを、1cm角に切る', 'onion carrot cabbage potato bacon', { tip: POTATO }],
    ['鍋にオリーブオイルを熱し、ベーコンと野菜を、中火で3分炒める', 'olive_oil', { min: 3 }],
    ['トマト缶、水、コンソメを入れ、わいたらアクを取り、弱めの中火で12分煮る', 'canned_tomato consomme', { min: 12, water: 130 }],
    ['塩で、味をととのえる', 'salt'],
  ],
  wakame_soup: [
    ['小ねぎを小口切りにする', 'scallion'],
    ['鍋に水と鶏ガラスープの素を煮立て、わかめを入れて1分煮る', 'chicken_stock dried_wakame', { min: 1, water: 180 }],
    ['しょうゆと塩で味をつけ、ごま油をたらす', 'soy_sauce salt sesame_oil'],
    ['器に盛って、小ねぎとごまをちらす', 'sesame'],
  ],
  chinese_egg_soup: [
    ['長ねぎは小口切りにし、卵はといておく', 'green_onion egg'],
    ['鍋に水と鶏ガラスープの素を煮立て、長ねぎと塩を入れる', 'chicken_stock salt', { water: 180, tip: '味をみて、うすければ塩を足す。' }],
    ['片栗粉を水でといて入れ、まぜながら1分煮て、とろみをつける', 'katakuriko', { min: 1 }],
    ['卵を細く回し入れ、ふんわりかたまったら火を止めて、ごま油をたらす', 'sesame_oil'],
  ],
  enoki_suimono: [
    ['えのきは石づきを切って長さを半分に、三つ葉は3cmに切る', 'enoki mitsuba'],
    ['鍋でだし汁を煮立て、えのきを入れて2分煮る', 'dashi', { min: 2 }],
    ['しょうゆと塩で味をつけ、三つ葉を入れて火を止める', 'soy_sauce salt'],
  ],
  potato_onion_miso: [
    ['じゃがいもはいちょう切り、玉ねぎは薄切りにする', 'potato onion', { tip: POTATO }],
    ['鍋にだし汁、じゃがいも、玉ねぎを入れ、中火で8分、やわらかくなるまで煮る', 'dashi', { min: 8 }],
    ['火を弱めて、みそをとき入れる', 'miso', { tip: MISO }],
  ],
  kinoko_miso: [
    ['しめじとえのきは石づきを切り、しめじはほぐし、えのきは長さを半分に切る', 'shimeji enoki'],
    ['鍋にだし汁ときのこを入れ、中火で4分煮る', 'dashi', { min: 4 }],
    ['火を弱めて、みそをとき入れる', 'miso', { tip: MISO }],
  ],
};

export const RAKU_DISHES: RecipeTable = {
  frozen_gyoza_yaki: [
    ['フライパンに油をひき、冷凍ぎょうざを並べて、中火にかける', 'salad_oil frozen_gyoza', { tip: '油や水がいらない品物もあるので、袋の焼き方どおりに焼く。' }],
    ['水を入れ、ふたをして、5分蒸し焼きにし、中まで火を通す', '', { min: 5, water: 25, tip: '袋に焼き方があれば、その時間にする。' }],
    ['ふたを取り、水分をとばして、パリッと焼く'],
    ['しょうゆと酢をまぜて、たれにする', 'soy_sauce vinegar'],
  ],
  tamago_udon: [
    ['長ねぎは斜め薄切りにし、卵はといておく', 'green_onion egg'],
    ['鍋に水、めんつゆ、長ねぎを煮立て、冷凍うどんを入れて、ほぐれるまで煮る', 'mentsuyu frozen_udon', { water: 280, tip: MENTSUYU }],
    ['片栗粉を水でといて入れ、まぜながら1分煮て、とろみをつける', 'katakuriko', { min: 1 }],
    ['卵を回し入れ、しっかりかたまったら火を止める'],
  ],
  deli_karaage_plate: [
    ['キャベツをせん切りにして、皿に盛る', 'cabbage'],
    ['惣菜の唐揚げを電子レンジで温めて、盛る', 'deli_karaage', { tip: '温めたあと、トースターで少し焼くと、衣がカリッとする。' }],
  ],
  retort_curry_rice: [
    ['ごはんを炊いておく', 'rice'],
    ['レトルトカレーを、袋の書き方どおりに温める', 'retort_curry'],
    ['ごはんを盛って、カレーをかける'],
  ],
  natto_gohan_miso: [
    ['ごはんを炊いておく', 'rice'],
    ['絹ごし豆腐はさいの目、小ねぎは小口切りにする', 'tofu_silken scallion'],
    ['鍋でだし汁を温め、豆腐とわかめを入れて、2分煮る', 'dashi dried_wakame', { min: 2 }],
    ['火を弱めて、みそをとき入れる', 'miso', { tip: MISO }],
    ['納豆をよくまぜてごはんにのせ、小ねぎをちらす', 'natto'],
  ],
  hiyashi_chuka: [
    ['きゅうりとハムは細切り、トマトはくし形に切る', 'cucumber ham tomato'],
    ['フライパンに油を薄くひき、といた卵を薄く焼いて火を通し、細切りにする', 'salad_oil egg'],
    ['中華麺を袋の時間どおりにゆで、冷たい水で洗って、水気をきる', 'chuka_men'],
    ['麺に具をのせて、付属のたれをかける'],
  ],
  yakisoba: [
    ['キャベツはざく切り、にんじんは短冊切りにする', 'cabbage carrot'],
    ['フライパンに油を熱し、豚こま切れ肉を中火で、色が変わるまで炒める', 'salad_oil pork_komagire'],
    ['にんじん、キャベツ、もやしを加えて、2分炒める', 'bean_sprouts', { min: 2 }],
    ['焼きそば麺と水を入れ、ほぐしながら2分炒める', 'yakisoba_men', { min: 2, water: 40 }],
    ['付属の調味料を入れて、全体にまぜながら炒める'],
  ],
  okonomiyaki: [
    ['キャベツを、粗いみじん切りにする', 'cabbage'],
    ['お好み焼き粉、水、卵をまぜ、キャベツを加えて、さっくりまぜる', 'okonomiyaki_flour egg', { water: 50 }],
    ['ホットプレートかフライパンに油を熱し、生地を2枚に分けて広げ、豚バラ薄切り肉をのせて、中火で5分焼く', 'salad_oil pork_belly', { min: 5, tip: 'ホットプレートは200度で。フライパンが1つなら、1枚ずつ焼く。' }],
    ['裏返して、ふたをし、弱めの中火で6分焼いて、肉と生地に火を通す', '', { min: 6, tip: '生地は、押さえつけない。' }],
    ['ソースとマヨネーズをぬり、かつお節をかける', 'sauce mayonnaise katsuobushi'],
  ],
  retort_pasta: [
    ['たっぷりの湯で、スパゲッティを袋の時間どおりにゆでる', 'pasta'],
    ['パスタソースを、袋の書き方どおりに温める', 'pasta_sauce'],
    ['湯をきって皿に盛り、パスタソースをかける'],
  ],
  pork_moyashi_range: [
    ['2人分ずつ、耐熱皿にもやしを広げ、豚こま切れ肉を重ならないようにのせる', 'bean_sprouts pork_komagire'],
    ['酒、塩、こしょうをふり、ふんわりラップをかける', 'sake salt pepper'],
    ['1皿ずつ、電子レンジ（600W）で6分加熱する', '', { min: 6 }],
    ['肉に赤いところがないのを確かめ、ごま油と、小口切りの小ねぎをかける', 'sesame_oil scallion', { tip: '赤いところがあれば、1分ずつ加熱を足す。' }],
  ],
  sabakan_cabbage_miso: [
    ['キャベツをざく切りにする', 'cabbage'],
    ['鍋にキャベツ、さば缶（汁ごと）、しょうが、水を入れる', 'mackerel_can ginger', { water: 40 }],
    ['ふたをして、中火で5分煮る', '', { min: 5 }],
    ['みそと砂糖を煮汁でといて加え、1分煮る', 'miso sugar', { min: 1 }],
  ],
  shirasu_don: [
    ['ごはんを炊いておく', 'rice'],
    ['小ねぎは小口切りにし、のりはちぎる', 'scallion nori'],
    ['ごはんに、のり、しらす、小ねぎ、ごまをのせて、しょうゆをかける', 'shirasu sesame soy_sauce'],
  ],
  kitsune_soba: [
    ['長ねぎを、小口切りにする', 'green_onion'],
    ['油揚げに熱湯をかけて、半分に切る', 'abura_age'],
    ['油揚げを、めんつゆの4分の1、砂糖、水で、汁気がなくなるまで5分煮る', 'mentsuyu*0.25 sugar', { min: 5, water: 40 }],
    ['残りのめんつゆと水を鍋で温めて、つゆを作る', 'mentsuyu*0.75', { water: 250, tip: MENTSUYU }],
    ['そばを袋の時間どおりにゆでて、湯をきる', 'soba'],
    ['そばにつゆをかけ、油揚げと長ねぎをのせる'],
  ],
};
