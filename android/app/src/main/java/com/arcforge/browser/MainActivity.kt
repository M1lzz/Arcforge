package com.arcforge.browser

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.*
import android.widget.*
import android.text.InputType
import android.graphics.drawable.GradientDrawable

class MainActivity : Activity() {
    private val blue = Color.rgb(13, 94, 175)
    private val pale = Color.rgb(239, 247, 255)
    private val ink = Color.rgb(18, 43, 72)
    private lateinit var root: LinearLayout
    private lateinit var address: EditText
    private lateinit var browserHost: FrameLayout
    private lateinit var titleBar: TextView
    private val tabs = mutableListOf<WebView>()
    private var active = 0
    private val prefs by lazy { getSharedPreferences("arcforge", Context.MODE_PRIVATE) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = blue
        window.navigationBarColor = Color.WHITE
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        buildUi()
        addTab(true)
    }

    private fun rounded(color: Int, radius: Float): GradientDrawable =
        GradientDrawable().apply { setColor(color); cornerRadius = radius }

    private fun button(label: String, action: () -> Unit): TextView =
        TextView(this).apply {
            text = label; textSize = 17f; gravity = Gravity.CENTER
            setTextColor(blue); background = rounded(pale, 24f)
            setPadding(15, 10, 15, 10)
            setOnClickListener { action() }
        }

    private fun buildUi() {
        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(Color.WHITE) }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            setPadding(14, 8, 14, 8); setBackgroundColor(blue)
        }
        val logo = TextView(this).apply {
            text = "A"; textSize = 21f; typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER; setTextColor(blue); background = rounded(Color.WHITE, 13f)
        }
        header.addView(logo, LinearLayout.LayoutParams(40, 40))
        titleBar = TextView(this).apply {
            text = "  arcforge"; textSize = 19f; typeface = Typeface.DEFAULT_BOLD; setTextColor(Color.WHITE)
        }
        header.addView(titleBar, LinearLayout.LayoutParams(0, -2, 1f))
        header.addView(button("▢") { showTabs() })
        header.addView(button("＋") { addTab(true) })
        root.addView(header)

        val addressRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            setPadding(10, 8, 10, 8); setBackgroundColor(Color.WHITE)
        }
        address = EditText(this).apply {
            hint = "Поиск или адрес сайта"; setSingleLine(true); textSize = 15f
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            imeOptions = EditorInfo.IME_ACTION_GO
            setPadding(15, 0, 10, 0); background = rounded(pale, 28f)
            setOnEditorActionListener { _, actionId, _ ->
                if (actionId == EditorInfo.IME_ACTION_GO || actionId == EditorInfo.IME_ACTION_DONE) {
                    navigate(text.toString()); true
                } else false
            }
        }
        addressRow.addView(address, LinearLayout.LayoutParams(0, 48, 1f))
        addressRow.addView(button("↵") { navigate(address.text.toString()) })
        root.addView(addressRow)

        browserHost = FrameLayout(this).apply { setBackgroundColor(Color.WHITE) }
        root.addView(browserHost, LinearLayout.LayoutParams(-1, 0, 1f))

        val bottom = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER
            setPadding(5, 7, 5, 7); setBackgroundColor(Color.WHITE)
            elevation = 8f
        }
        listOf<Pair<String, () -> Unit>>(
            "‹" to { goBack() }, "›" to { current()?.goForward(); Unit },
            "↻" to { current()?.reload(); Unit }, "⌂" to { showHome() },
            "☆" to { saveBookmark() }, "♫" to { openSpotify() }
        ).forEach { (label, action) ->
            bottom.addView(button(label, action), LinearLayout.LayoutParams(0, 48, 1f).apply { setMargins(3, 0, 3, 0) })
        }
        root.addView(bottom)
        setContentView(root)
    }

    private fun current(): WebView? = tabs.getOrNull(active)

    private fun makeWebView(): WebView = WebView(this).apply {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.loadsImagesAutomatically = true
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.setSupportMultipleWindows(false)
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.safeBrowsingEnabled = true
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                if (uri.scheme == "http" || uri.scheme == "https") return false
                if (uri.scheme == "intent") {
                    try { startActivity(Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME)) } catch (_: Exception) {}
                    return true
                }
                return true
            }
            override fun onPageFinished(view: WebView, url: String) {
                if (view === current()) {
                    address.setText(url)
                    titleBar.text = "  " + (view.title?.take(22) ?: "arcforge")
                }
            }
        }
        webChromeClient = WebChromeClient()
        addJavascriptInterface(object {
            @JavascriptInterface fun open(url: String) { runOnUiThread { navigate(url) } }
            @JavascriptInterface fun search(query: String) { runOnUiThread { navigate(query) } }
        }, "AndroidBridge")
        setDownloadListener { url, _, contentDisposition, mimeType, _ ->
            val request = android.app.DownloadManager.Request(Uri.parse(url))
                .setMimeType(mimeType)
                .setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setTitle(URLUtil.guessFileName(url, contentDisposition, mimeType))
                .setDestinationInExternalFilesDir(this@MainActivity, android.os.Environment.DIRECTORY_DOWNLOADS, URLUtil.guessFileName(url, contentDisposition, mimeType))
            (getSystemService(DOWNLOAD_SERVICE) as android.app.DownloadManager).enqueue(request)
            Toast.makeText(this@MainActivity, "Загрузка началась", Toast.LENGTH_SHORT).show()
        }
    }

    private fun addTab(home: Boolean) {
        val web = makeWebView()
        tabs.add(web)
        active = tabs.lastIndex
        browserHost.addView(web, FrameLayout.LayoutParams(-1, -1))
        showOnlyActive()
        if (home) showHome()
    }

    private fun showOnlyActive() {
        tabs.forEachIndexed { index, web -> web.visibility = if (index == active) View.VISIBLE else View.GONE }
        current()?.let { address.setText(it.url ?: "") }
    }

    private fun showTabs() {
        val names = tabs.mapIndexed { i, w -> "${i + 1}. ${w.title ?: w.url ?: "Новая вкладка"}" }.toMutableList()
        names.add("＋ Новая вкладка")
        AlertDialog.Builder(this).setTitle("Вкладки").setItems(names.toTypedArray()) { _, which ->
            if (which == tabs.size) addTab(true) else { active = which; showOnlyActive() }
        }.setNegativeButton("Закрыть текущую") { _, _ ->
            if (tabs.size > 1) {
                browserHost.removeView(tabs[active]); tabs[active].destroy(); tabs.removeAt(active)
                active = (active - 1).coerceAtLeast(0); showOnlyActive()
            } else showHome()
        }.show()
    }

    private fun navigate(raw: String) {
        val value = raw.trim()
        if (value.isEmpty()) return
        val url = when {
            value.startsWith("https://") || value.startsWith("http://") -> value
            value.contains(".") && !value.contains(" ") -> "https://$value"
            else -> "https://duckduckgo.com/?q=" + Uri.encode(value)
        }
        current()?.loadUrl(url)
    }

    private fun showHome() {
        current()?.loadDataWithBaseURL("https://arcforge.local/", homeHtml(), "text/html", "UTF-8", null)
        address.setText("")
        titleBar.text = "  arcforge"
    }

    private fun homeHtml() = """
        <!doctype html><html lang="ru"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
        *{box-sizing:border-box}body{margin:0;padding:34px 20px;font-family:Arial,sans-serif;color:#122b48;background:linear-gradient(160deg,#fff,#eaf5ff)}
        .logo{margin:12vh auto 12px;width:66px;height:66px;border-radius:20px;background:#0d5eaf;color:white;display:grid;place-items:center;font-size:34px;font-weight:bold}
        h1{text-align:center;font-size:32px;margin:12px 0;color:#0d5eaf}p{text-align:center;color:#53708e}
        form{display:flex;gap:8px;margin:28px 0}input{min-width:0;flex:1;padding:16px;border:1px solid #c9def3;border-radius:18px;font-size:16px}
        button{border:0;border-radius:16px;background:#0d5eaf;color:white;padding:0 18px;font-size:15px}
        .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin-top:24px}
        .tile{display:block;text-decoration:none;text-align:center;padding:22px 10px;background:white;border:1px solid #dceaf8;border-radius:18px;color:#0d5eaf;font-weight:bold;box-shadow:0 5px 18px #0d5eaf12}
        .tile small{display:block;color:#6b8299;font-weight:normal;margin-top:6px}
        .note{text-align:center;font-size:12px;margin-top:35px;color:#7890a8}
        </style><div class="logo">A</div><h1>Открывай больше.</h1><p>Твой мир. Твой темп. Твои правила.</p>
        <form onsubmit="AndroidBridge.search(document.getElementById('q').value);return false"><input id="q" placeholder="Что будем искать?"><button>Найти</button></form>
        <div class="grid">
        <a class="tile" href="#" onclick="AndroidBridge.open('https://www.google.com');return false">Google<small>Поиск</small></a>
        <a class="tile" href="#" onclick="AndroidBridge.open('https://www.youtube.com');return false">YouTube<small>Видео</small></a>
        <a class="tile" href="#" onclick="AndroidBridge.open('https://www.wikipedia.org');return false">Wikipedia<small>Знания</small></a>
        <a class="tile" href="#" onclick="AndroidBridge.open('https://github.com');return false">GitHub<small>Проекты</small></a>
        </div><div class="note">ARCFORGE · PRIVATE BY DESIGN</div>
    """.trimIndent() + """
        <script>
        </script></html>
    """


    private fun goBack() {
        val web = current() ?: return
        if (web.canGoBack()) web.goBack() else showHome()
    }

    private fun saveBookmark() {
        val url = current()?.url ?: return
        val set = prefs.getStringSet("bookmarks", emptySet())?.toMutableSet() ?: mutableSetOf()
        set.add(url); prefs.edit().putStringSet("bookmarks", set).apply()
        Toast.makeText(this, "Закладка сохранена", Toast.LENGTH_SHORT).show()
    }

    private fun openSpotify() {
        try { startActivity(packageManager.getLaunchIntentForPackage("com.spotify.music") ?: Intent(Intent.ACTION_VIEW, Uri.parse("https://open.spotify.com/"))) }
        catch (_: Exception) { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://open.spotify.com/"))) }
    }

    override fun onBackPressed() { goBack() }

    override fun onDestroy() {
        tabs.forEach { it.destroy() }
        super.onDestroy()
    }
}
