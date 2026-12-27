// アプリに書き足した、小さな部品（android/app/src/main/java/… と ios/App/App/SettingsPlugin.swift）。
import { registerPlugin } from '@capacitor/core';

interface AppSettingsPlugin {
  /** スマホの設定の、このアプリの通知の画面を開く。 */
  openNotifications(): Promise<void>;
}

export const AppSettings = registerPlugin<AppSettingsPlugin>('AppSettings');

/** Android だけ（iPhone の通知は、いつも時刻どおりに出る）。しくみは TimerAlarm.java。 */
interface TimerAlarmPlugin {
  /** 料理のタイマーの通知が遅れないように、times（ミリ秒）の時刻に端末を起こす。空なら、やめる。 */
  set(options: { times: number[] }): Promise<void>;
}

export const TimerAlarm = registerPlugin<TimerAlarmPlugin>('TimerAlarm');
