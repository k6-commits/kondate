// アプリに書き足した、小さな部品（android/…/SettingsPlugin.java と ios/App/App/SettingsPlugin.swift）。
import { registerPlugin } from '@capacitor/core';

interface AppSettingsPlugin {
  /** スマホの設定の、このアプリの通知の画面を開く。 */
  openNotifications(): Promise<void>;
}

export const AppSettings = registerPlugin<AppSettingsPlugin>('AppSettings');
