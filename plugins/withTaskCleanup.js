const { withAndroidManifest, withMainActivity, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const withTaskCleanup = (config) => {
  // 1. Copy VemodraTaskCleanupService.kt to the project during prebuild
  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const targetDir = path.join(
        config.modRequest.platformProjectRoot,
        'app/src/main/java/com/vemodra/music'
      );
      fs.mkdirSync(targetDir, { recursive: true });
      const targetFile = path.join(targetDir, 'VemodraTaskCleanupService.kt');
      const serviceCode = `package com.vemodra.music

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder

class VemodraTaskCleanupService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        try {
            val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            notificationManager?.cancelAll()
            val audioServiceClass = Class.forName("expo.modules.audio.service.AudioControlsService")
            stopService(Intent(this, audioServiceClass))
        } catch (e: Exception) {
            e.printStackTrace()
        }
        stopSelf()
    }
}
`;
      fs.writeFileSync(targetFile, serviceCode, 'utf8');
      return config;
    },
  ]);

  // 2. Ensure VemodraTaskCleanupService is registered in AndroidManifest.xml
  config = withAndroidManifest(config, (config) => {
    const mainApplication = config.modResults.manifest.application[0];
    if (!mainApplication.service) {
      mainApplication.service = [];
    }
    const serviceName = '.VemodraTaskCleanupService';
    const exists = mainApplication.service.some(
      (s) => s.$ && s.$['android:name'] === serviceName
    );
    if (!exists) {
      mainApplication.service.push({
        $: {
          'android:name': serviceName,
          'android:exported': 'false',
          'android:stopWithTask': 'false',
        },
      });
    }
    return config;
  });

  // 3. Hook into MainActivity.kt lifecycle
  config = withMainActivity(config, (config) => {
    let contents = config.modResults.contents;
    if (!contents.includes('VemodraTaskCleanupService')) {
      contents = contents.replace(
        'super.onCreate(null)',
        'super.onCreate(null)\n    try {\n      startService(android.content.Intent(this, VemodraTaskCleanupService::class.java))\n    } catch (e: Exception) {}'
      );
      contents = contents.replace(
        'class MainActivity : ReactActivity() {',
        'class MainActivity : ReactActivity() {\n  override fun onDestroy() {\n    super.onDestroy()\n    try {\n      val notificationManager = getSystemService(android.content.Context.NOTIFICATION_SERVICE) as? android.app.NotificationManager\n      notificationManager?.cancelAll()\n      val audioServiceClass = Class.forName("expo.modules.audio.service.AudioControlsService")\n      stopService(android.content.Intent(this, audioServiceClass))\n    } catch (e: Exception) {}\n  }'
      );
      config.modResults.contents = contents;
    }
    return config;
  });

  return config;
};

module.exports = withTaskCleanup;
