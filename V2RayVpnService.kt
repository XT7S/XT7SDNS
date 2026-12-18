package __PACKAGE__

import android.content.Intent
import android.net.VpnService
import android.os.ParcelFileDescriptor
import java.lang.reflect.InvocationHandler
import java.lang.reflect.InvocationTargetException
import java.lang.reflect.Proxy

/**
 * V2Ray / Xray VPN.
 * The Xray core comes from libv2ray.aar (AndroidLibXrayLite). It is called through reflection,
 * so the app still builds and runs when the AAR is missing (the app then reports "engine missing").
 * Xray reads the TUN device itself (tun inbound); this app is excluded from the VPN, so Xray's own
 * outgoing connections never loop back into the tunnel.
 */
class V2RayVpnService : VpnService() {

    companion object {
        const val ACTION_STOP = "__PACKAGE__.V2_STOP"
        const val EXTRA_CONFIG = "config"

        @Volatile
        var running = false

        @Volatile
        var lastError: String? = null

        fun engineAvailable(): Boolean = try {
            Class.forName("libv2ray.Libv2ray")
            true
        } catch (e: Throwable) {
            false
        }
    }

    private var tun: ParcelFileDescriptor? = null
    private var controller: Any? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopCore()
            stopSelf()
            return START_NOT_STICKY
        }
        val cfg = intent?.getStringExtra(EXTRA_CONFIG)
        if (cfg.isNullOrEmpty()) {
            lastError = "Empty config"
            stopSelf()
            return START_NOT_STICKY
        }
        Thread({ startCore(cfg) }, "v2ray-start").start()
        return START_NOT_STICKY
    }

    private fun startCore(cfg: String) {
        stopCore()
        lastError = null
        try {
            val builder = Builder()
                .setSession("Abrino V2Ray")
                .setMtu(1500)
                .addAddress("172.19.0.1", 30)
                .addRoute("0.0.0.0", 0)
                .addDnsServer("1.1.1.1")
                .addDnsServer("8.8.8.8")
            try {
                builder.addDisallowedApplication(packageName)
            } catch (e: Exception) {
            }
            val pfd = builder.establish() ?: throw IllegalStateException("VPN interface could not be created")
            tun = pfd
            val fd = pfd.fd
            try {
                android.system.Os.setenv("xray.tun.fd", fd.toString(), true)
                android.system.Os.setenv("XRAY_TUN_FD", fd.toString(), true)
            } catch (e: Throwable) {
            }

            val lib = Class.forName("libv2ray.Libv2ray")
            val handlerCls = Class.forName("libv2ray.CoreCallbackHandler")
            lib.getMethod("initCoreEnv", String::class.java, String::class.java)
                .invoke(null, filesDir.absolutePath, "abrino-dns-xudp-key")

            val handler = Proxy.newProxyInstance(
                handlerCls.classLoader,
                arrayOf(handlerCls),
                InvocationHandler { _, method, _ ->
                    when (method.name) {
                        "equals" -> false
                        "hashCode" -> 0
                        "toString" -> "AbrinoCoreHandler"
                        else -> if (method.returnType == java.lang.Long.TYPE) 0L else null
                    }
                }
            )
            val ctl = lib.getMethod("newCoreController", handlerCls).invoke(null, handler)
                ?: throw IllegalStateException("newCoreController returned null")
            controller = ctl
            ctl.javaClass.getMethod("startLoop", String::class.java, Int::class.javaPrimitiveType)
                .invoke(ctl, cfg, fd)
            running = true
        } catch (t: Throwable) {
            val root = if (t is InvocationTargetException && t.cause != null) t.cause!! else t
            lastError = root.message ?: root.toString()
            stopCore()
            stopSelf()
        }
    }

    private fun stopCore() {
        val c = controller
        controller = null
        if (c != null) {
            try {
                c.javaClass.getMethod("stopLoop").invoke(c)
            } catch (e: Throwable) {
            }
        }
        try {
            tun?.close()
        } catch (e: Exception) {
        }
        tun = null
        running = false
    }

    override fun onRevoke() {
        stopCore()
        super.onRevoke()
    }

    override fun onDestroy() {
        stopCore()
        super.onDestroy()
    }
}
