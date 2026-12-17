from playwright.sync_api import expect


def test_shell_loads_rtl_and_navigates(site_url, page):
    page.goto(site_url)
    expect(page.locator("html")).to_have_attribute("dir", "rtl")
    expect(page.locator("#screen-title")).to_have_text("مسیر امروز")
    page.locator("nav button", has_text="واژگان").click()
    expect(page.locator("#screen-title")).to_have_text("واژگان")
    expect(page.locator("#screen-vocab .empty-state")).to_be_visible()
    page.locator("nav button", has_text="پیشرفت").click()
    page.locator("[data-nav='#/sources']").click()
    expect(page.locator("#screen-title")).to_have_text("منابع")
    expect(page.locator("#sources-list .source-card").first).to_be_visible()


def test_offline_reload(site_url, mobile_context, page):
    page.goto(site_url)
    page.wait_for_load_state("networkidle")
    page.evaluate("navigator.serviceWorker.ready")
    mobile_context.set_offline(True)
    page.reload()
    expect(page.locator("#screen-title")).to_have_text("مسیر امروز")
    expect(page.locator("#offline-banner")).to_be_visible()
    mobile_context.set_offline(False)


def test_backup_restore_roundtrip(site_url, browser, page):
    page.goto(site_url)
    page.wait_for_load_state("networkidle")
    page.locator("nav button", has_text="پیشرفت").click()
    page.locator("[data-nav='#/settings']").click()
    page.locator("#theme-toggle").click()
    expect(page.locator("html")).to_have_attribute("data-theme", "light")
    with page.expect_download() as download_info:
        page.locator("#export-btn").click()
    backup = download_info.value

    fresh = browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=3,
        is_mobile=True,
        has_touch=True,
    )
    fresh_page = fresh.new_page()
    fresh_page.on("dialog", lambda dialog: dialog.accept())
    fresh_page.goto(site_url)
    fresh_page.wait_for_load_state("networkidle")
    expect(fresh_page.locator("html")).not_to_have_attribute("data-theme", "light")
    fresh_page.locator("#import-file").set_input_files(backup.path())
    fresh_page.wait_for_timeout(500)
    expect(fresh_page.locator("html")).to_have_attribute("data-theme", "light")
    fresh.close()
