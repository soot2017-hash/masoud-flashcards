from playwright.sync_api import expect


def test_writing_lists_prompts_and_switches_module(site_url, page):
    page.goto(site_url + "#/writing")
    page.wait_for_load_state("networkidle")
    expect(page.locator("#screen-title")).to_have_text("نوشتن")
    expect(page.locator("#writing-prompts li")).to_have_count(16)
    page.locator("#mode-general").click()
    page.wait_for_timeout(300)
    expect(page.locator("#writing-prompts li")).to_have_count(14)
    page.locator("#mode-academic").click()
    page.wait_for_timeout(300)
    expect(page.locator("#writing-prompts li")).to_have_count(16)


def test_writing_editor_word_count_and_save(site_url, page):
    page.goto(site_url + "#/writing")
    page.wait_for_load_state("networkidle")
    page.locator("#writing-prompts li button").first.click()
    expect(page.locator("#writing-editor")).to_be_visible()
    expect(page.locator("#writing-prompt")).not_to_have_text("")
    text = " " + " ".join(["word"] * 12)
    page.locator("#writing-text").fill(text)
    expect(page.locator("#writing-count")).to_contain_text("۱۲ کلمه")
    page.locator("#writing-save").click()
    page.goto(site_url + "#/writing")
    page.wait_for_load_state("networkidle")
    expect(page.locator("#writing-attempts li")).to_have_count(1)
    expect(page.locator("#writing-empty")).to_be_hidden()


def test_writing_saved_attempt_reopens(site_url, page):
    page.goto(site_url + "#/writing")
    page.wait_for_load_state("networkidle")
    page.locator("#writing-prompts li button").first.click()
    page.locator("#writing-text").fill("saved attempt body text")
    page.locator("#writing-save").click()
    page.goto(site_url + "#/writing")
    page.wait_for_load_state("networkidle")
    page.locator("#writing-attempts li button.task").first.click()
    expect(page.locator("#writing-editor")).to_be_visible()
    expect(page.locator("#writing-text")).to_have_value("saved attempt body text")


def test_speaking_parts_list_items(site_url, page):
    page.goto(site_url + "#/speaking")
    page.wait_for_load_state("networkidle")
    expect(page.locator("#screen-title")).to_have_text("صحبت کردن")
    page.locator("[data-speak='part2']").click()
    page.wait_for_timeout(300)
    expect(page.locator("#speaking-items li")).to_have_count(8)
    page.locator("[data-speak='part1']").click()
    page.wait_for_timeout(300)
    expect(page.locator("#speaking-items li")).to_have_count(6)


def test_speaking_part2_timer_and_note_save(site_url, page):
    page.goto(site_url + "#/speaking")
    page.wait_for_load_state("networkidle")
    page.locator("[data-speak='part2']").click()
    page.wait_for_timeout(300)
    page.locator("#speaking-items li button").first.click()
    expect(page.locator("#speaking-drill")).to_be_visible()
    expect(page.locator("#speaking-timerbox")).to_be_visible()
    expect(page.locator("#speaking-timer-label")).to_contain_text("آماده‌سازی")
    page.wait_for_timeout(1200)
    expect(page.locator("#speaking-timer")).not_to_have_text("1:00")
    expect(page.locator("#recording-note")).not_to_have_text("")
    page.locator("#speaking-notes").fill("used linking words: moreover, however")
    page.locator("#speaking-save").click()
    page.goto(site_url + "#/speaking")
    page.wait_for_load_state("networkidle")
    expect(page.locator("#speaking-attempts li")).to_have_count(1)
