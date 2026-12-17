from playwright.sync_api import expect


def open_dog_card(page, site_url):
    page.goto(site_url + "#/vocab/dog")
    expect(page.locator("#card-word")).to_have_text("dog")
    page.locator("#reveal-btn").click()
    expect(page.locator("#card-senses")).to_be_visible()


def test_vocab_search_card_reveal_and_add(site_url, page):
    page.goto(site_url + "#/vocab")
    page.locator("#vocab-search").fill("dog")
    page.locator("#vocab-search").press("Enter")
    expect(page.locator("#card-word")).to_have_text("dog")
    expect(page.locator("#card-senses")).to_be_hidden()
    page.locator("#reveal-btn").click()
    expect(page.locator("#card-senses")).to_be_visible()
    expect(page.locator("#card-senses .pos-label").first).to_have_text("noun")
    expect(page.locator("#card-senses .sense-def").first).to_be_visible()
    page.locator("#add-card-btn").click()
    page.locator("nav button", has_text="واژگان").click()
    expect(page.locator("#days-list .task").first).to_be_visible()
    expect(page.locator("#days-list .task")).to_contain_text("1 کارت")


def test_vocab_duplicate_and_spelling(site_url, page):
    open_dog_card(page, site_url)
    expect(page.locator("#add-card-btn")).to_be_visible()
    page.locator("#add-card-btn").click()
    expect(page.locator("#add-card-btn")).to_be_hidden()
    page.locator("#spell-btn").click()
    page.locator("#spell-input").fill("dg")
    page.locator("#spell-input").press("Enter")
    expect(page.locator("#spell-result")).to_contain_text("نادرست ✗")
    page.locator("#spell-input").fill("dog")
    page.locator("#spell-input").press("Enter")
    expect(page.locator("#spell-result")).to_have_text("درست ✓")


def test_vocab_day_browse_and_meta(site_url, page):
    open_dog_card(page, site_url)
    page.locator("#add-card-btn").click()
    expect(page.locator("#card-meta")).to_contain_text("مرور: 0 بار")
    page.locator("nav button", has_text="واژگان").click()
    page.locator("#days-list .task").first.click()
    expect(page.locator("#day-title")).to_contain_text("روز")
    expect(page.locator("#day-list .task").first).to_contain_text("dog")
    page.locator("#day-back").click()
    expect(page.locator("#days-list .task").first).to_be_visible()
