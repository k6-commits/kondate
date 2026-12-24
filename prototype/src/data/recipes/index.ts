// 夕食の料理の作り方（料理マスタの id → 手順）。書き方の決まりは format.ts。
// 朝ごはんとお弁当（extras.ts）は、作り方を持たない（どれも、焼くだけ・ゆでるだけの品）。
import { parseRecipes } from './format';
import { EGG, FISH, SEAFOOD, TOFU } from './mains-fish';
import { BEEF, CHICKEN, GROUND, PORK } from './mains-meat';
import { RAKU_DISHES, SIDE_DISHES, SOUP_DISHES } from './sides';
import {
  INDIAN_RECIPES,
  ITALIAN_RECIPES,
  KOREAN_RECIPES,
  MEXICAN_RECIPES,
  OTHER_ASIAN_RECIPES,
  THAI_RECIPES,
  VIETNAMESE_RECIPES,
} from './world';

export const RECIPES = parseRecipes(
  CHICKEN,
  PORK,
  BEEF,
  GROUND,
  FISH,
  SEAFOOD,
  EGG,
  TOFU,
  SIDE_DISHES,
  SOUP_DISHES,
  RAKU_DISHES,
  KOREAN_RECIPES,
  ITALIAN_RECIPES,
  THAI_RECIPES,
  VIETNAMESE_RECIPES,
  INDIAN_RECIPES,
  OTHER_ASIAN_RECIPES,
  MEXICAN_RECIPES,
);
