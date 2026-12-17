from playwright.sync_api import expect


def test_grammar_lists_all_topics(site_url, page):
    page.goto(site_url + "#/grammar")
    page.wait_for_load_state("networkidle")
    expect(page.locator("#screen-title")).to_have_text("گرامر")
    expect(page.locator("#grammar-topics li")).to_have_count(30)


def test_grammar_quiz_flow(site_url, page):
    page.goto(site_url + "#/grammar")
    page.wait_for_load_state("networkidle")
    page.locator("#grammar-topics li button").first.click()
    expect(page.locator("#grammar-quiz")).to_be_visible()
    for _ in range(8):
        expect(page.locator("#quiz-options .option")).to_have_count(4)
        page.locator("#quiz-options .option").first.click()
        page.wait_for_timeout(500)
    expect(page.locator("#quiz-result")).to_be_visible()
    expect(page.locator("#quiz-score")).to_contain_text("نتیجه:")


def test_grammar_wrong_answer_is_saved_for_review(site_url, page):
    page.goto(site_url + "#/grammar")
    page.wait_for_load_state("networkidle")
    page.locator("#grammar-topics li button").first.click()
    for _ in range(8):
        expect(page.locator("#quiz-options .option")).to_have_count(4)
        page.locator("#quiz-options .option").first.click()
        page.wait_for_timeout(500)
    expect(page.locator("#quiz-result")).to_be_visible()
    page.locator("#quiz-back").click()
    expect(page.locator("#grammar-home")).to_be_visible()
    expect(page.locator("#grammar-review-count")).to_contain_text("سؤال برای مرور")


def test_dictation_fallback_and_check(site_url, page):
    page.goto(site_url + "#/dictation/numbers")
    page.wait_for_load_state("networkidle")
    expect(page.locator("#dictation-drill")).to_be_visible()
    page.locator("#dictation-play").click()
    answer = page.evaluate("window.__dictationItem")
    assert answer is not None
    page.locator("#dictation-input").fill(answer)
    page.locator("#dictation-check").click()
    expect(page.locator("#dictation-diff .diff-ok").first).to_be_visible()
    page.locator("#dictation-next").click()
    expect(page.locator("#dictation-input")).to_have_value("")


def test_dictation_wrong_words_marked(site_url, page):
    page.goto(site_url + "#/dictation/sentences")
    page.wait_for_load_state("networkidle")
    page.locator("#dictation-play").click()
    answer = page.evaluate("window.__dictationItem")
    page.locator("#dictation-input").fill("this is a wrong sentence on purpose")
    page.locator("#dictation-check").click()
    expect(page.locator("#dictation-diff .diff-bad").first).to_be_visible()
    assert answer.strip() != ""
