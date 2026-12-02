import sys
from playwright.sync_api import sync_playwright

out = sys.argv[1]
errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for name, vp in [("desktop", {"width": 1280, "height": 860}), ("mobile", {"width": 390, "height": 844})]:
        pg = b.new_page(viewport=vp)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("https://unpkg.com/**", lambda r: r.abort())
        pg.goto("http://localhost:8787/")
        pg.wait_for_selector("#login:not([hidden])")
        pg.screenshot(path=f"{out}/{name}-1-login.png")
        pg.fill("#login-password", "wrong")
        pg.click("#login-form button")
        pg.wait_for_function("document.querySelector('#login-error').textContent.length > 0")
        pg.fill("#login-password", "test-password")
        pg.click("#login-form button")
        pg.wait_for_selector(".card")
        pg.wait_for_timeout(400)
        pg.screenshot(path=f"{out}/{name}-2-cards.png", full_page=True)
        if name == "desktop":
            # 投票：先要求输入名字
            pg.click("[data-vote=recG7h8i9]")
            pg.fill("#me-input", "小明")
            pg.click("#me-form button")
            pg.wait_for_function("document.querySelector('[data-vote=recG7h8i9]').classList.contains('on')")
            # 详情
            pg.click("[data-open=recA1b2c3] h3")
            pg.wait_for_selector("#detail[open]")
            pg.screenshot(path=f"{out}/{name}-3-detail.png")
            pg.click("#detail [data-close]")
            # 筛选
            pg.click("[data-type='景点']")
            assert pg.locator(".card").count() == 1, pg.locator(".card").count()
            pg.click("[data-type='']")
            # 行程
            pg.click("[data-view=plan]")
            pg.wait_for_selector(".col")
            pg.drag_and_drop("[data-id=recD4e5f6].mini", ".col[data-day='Day 3']")
            pg.wait_for_timeout(400)
            assert pg.locator(".col[data-day='Day 3'] .mini").count() == 1
            pg.screenshot(path=f"{out}/{name}-4-plan.png")
            # 加店
            pg.click("[data-view=cards]")
            pg.click("#add-btn")
            pg.fill("#add-form input[name=name]", "伏见稻荷大社")
            pg.select_option("#add-form select[name=type]", "景点")
            pg.click("[data-fire='4']")
            pg.fill("#geo-q", "伏见稻荷")
            pg.click("#geo-btn")
            pg.click("[data-geo='0']")
            pg.screenshot(path=f"{out}/{name}-5-add.png")
            pg.click("#add-submit")
            pg.wait_for_function("!document.querySelector('#add').open")
            pg.wait_for_function("[...document.querySelectorAll('.card h3')].some(h => h.textContent.includes('伏见稻荷大社'))")
            pg.click("[data-view=map]")
            pg.wait_for_timeout(300)
            pg.screenshot(path=f"{out}/{name}-6-map-offline.png")
        pg.close()
    b.close()
print("page errors:", errors)
