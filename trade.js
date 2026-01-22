const puppeteer = require('puppeteer');

/**
 * 🤖 浏览器自动交易脚本 (Browser Bot)
 * 
 * 原理:
 * 1. 连接到你已经打开的 Chrome 浏览器 (保留你的钱包登录状态)
 * 2. 自动点击页面上的买/卖按钮和输入金额
 * 3. 等待你手动在钱包中确认交易 (或由脚本辅助点击)
 * 
 * 前提:
 * 你必须以 "远程调试模式" 启动 Chrome:
 * /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222
 */

const readline = require('readline');

// === 配置区 (默认值) ===
let CONFIG = {
    TOKEN_URL: 'https://o1.exchange/base/detail/0x33645a0fe56fc3232ee69a48dfde494b5f8a305c', // LMTS
    AMOUNT: '10',        // 默认 10 USDC
    CYCLES: 1,           // 默认 1 次
    INTERVAL: 3000,      // 间隔 ms
};

function askQuestion(query) {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
    });
    return new Promise(resolve => rl.question(query, ans => {
        rl.close();
        resolve(ans);
    }));
}

async function main() {
    console.log("\n💬 欢迎使用全自动刷量机器人！");

    // 1. 询问交互输入
    const amountAns = await askQuestion("💰 请输入每次交易金额 (USDC) [默认 10]: ");
    if (amountAns.trim()) CONFIG.AMOUNT = amountAns.trim();

    const cyclesAns = await askQuestion("🔄 请输入循环次数 [默认 1]: ");
    if (cyclesAns.trim()) CONFIG.CYCLES = parseInt(cyclesAns.trim());

    console.log(`\n✅ 配置已确认: 每次 ${CONFIG.AMOUNT} USDC, 共 ${CONFIG.CYCLES} 次循环`);
    console.log("------------------------------------------------------");

    console.log("🤖 正在连接到已打开的 Chrome (端口 9222)...");

    let browser;
    try {
        browser = await puppeteer.connect({
            browserURL: 'http://127.0.0.1:9222',
            defaultViewport: null
        });
    } catch (err) {
        console.error("❌ 连接失败！请检查 Chrome 是否以调试模式启动。");
        process.exit(1);
    }

    console.log("✅ 连接成功！");

    const pages = await browser.pages();
    let page = pages.find(p => p.url().includes('o1.exchange/base/detail'));

    if (!page) {
        console.log("⚠️  未找到交易页，正在新建...");
        page = await browser.newPage();
        await page.goto(CONFIG.TOKEN_URL);
    } else {
        console.log("✅ 找到现有交易页");
        await page.bringToFront();
    }

    for (let i = 1; i <= CONFIG.CYCLES; i++) {
        console.log(`\n=== 🔄 循环 ${i}/${CONFIG.CYCLES} ===`);

        try {
            // --- 1. 买入 ---
            console.log("📈 [买入] 准备操作...");
            await performBuy(page);

            console.log("   ✅ 买入提交，等待 5 秒...");
            await delay(5000);

            // --- 2. 卖出 ---
            console.log("📉 [卖出] 准备操作...");
            await performSell(page);

            console.log("   ✅ 卖出提交，等待 5 秒...");
            await delay(5000);

        } catch (err) {
            console.error(`❌ 循环 ${i} 出错:`, err.message);
        }
    }

    console.log("\n🎉 完成！");
    await browser.disconnect();
}

async function performBuy(page) {
    // 1. 切换 Tab
    const tabSelector = 'xpath///button[contains(@id, "-trigger-buy")]';
    const [tabBtn] = await page.$$(tabSelector);
    if (tabBtn) await tabBtn.click();
    else throw new Error("找不到 Buy 切换按钮");

    // 2. 输入金额 (10 USDC)
    const inputSelector = 'input#amount';
    await page.waitForSelector(inputSelector);
    await page.click(inputSelector, { clickCount: 3 });
    await page.type(inputSelector, CONFIG.AMOUNT);

    // 3. 智能等待：等待按钮从 "Buy 0 ..." 变为 "Buy 123 ..."
    // console.log("   等待价格计算...");
    await waitForButtonState(page, 'Buy', false);
    await waitForButtonState(page, 'Buy');

    // 4. 点击
    await clickAction(page, 'Buy');
}

async function performSell(page) {
    // 1. 切换 Tab
    const tabSelector = 'xpath///button[contains(@id, "-trigger-sell")]';
    const [tabBtn] = await page.$$(tabSelector);
    if (tabBtn) await tabBtn.click();
    else throw new Error("找不到 Sell 切换按钮");

    // 2. 点击 100% 按钮 (替代输入)
    // console.log("   点击 '100' (100%) 按钮...");

    // 经检查，这是一个 span 标签，不是 button
    const maxBtnSelector = 'xpath///span[normalize-space(.)="100"]';

    try {
        await page.waitForSelector(maxBtnSelector, { visible: true, timeout: 3000 });
        const [maxBtn] = await page.$$(maxBtnSelector);
        if (maxBtn) {
            await maxBtn.click();
        } else {
            throw new Error("Element check failed");
        }
    } catch (e) {
        console.error("未能找到 '100' 文本元素...");
        throw new Error("无法选择 100% 卖出比例 (找不到 '100' 标签)");
    }

    // 3. 智能等待：等待按钮从 "Sell 0 ..." 变为 "Sell 123 ..."
    // console.log("   等待价格计算...");
    // 等待两次状态确认，确保 UI 响应
    await waitForButtonState(page, 'Sell');

    // 4. 点击
    await clickAction(page, 'Sell');
}

/**
 * 等待按钮状态变为可交易 (数值 > 0)
 */
async function waitForButtonState(page, type) {
    const maxRetries = 120; // 60秒
    // console.log(`\n   ⏳ 等待 ${type} 价格计算...`);

    for (let i = 0; i < maxRetries; i++) {
        // 获取所有包含 Buy/Sell 的可用按钮
        const btnSelector = `xpath///button[contains(., '${type}') and not(@disabled)]`;
        const buttons = await page.$$(btnSelector);

        let targetBtn = null;
        let targetText = "";

        // 遍历找到那个包含金额 "($...)" 的按钮
        for (const btn of buttons) {
            const rawText = await page.evaluate(el => el.textContent, btn);
            if (rawText.includes('($')) {
                targetBtn = btn;
                targetText = rawText.replace(/\s+/g, ' ').trim();
                break;
            }
        }

        if (targetBtn) {
            // 找到了交易按钮，检查金额
            // if (i % 2 === 0) console.log(`      当前交易按钮: [${targetText}]`);

            const isZero = targetText.includes('($0)') || targetText.includes('($0.00)') || targetText.includes('($0.');
            const isAbsoluteZero = targetText.includes('($0)') || targetText.includes('($0.00)');

            if (!isAbsoluteZero) {
                // console.log(`   ✅ 计算完成: "${targetText}"`);
                return;
            }
        } else {
            // if (i % 5 === 0) console.log(`      (未找到包含金额的 ${type} 按钮, 只看到了 Tab Check?)`);
        }

        await delay(500);
    }
    throw new Error(`等待 ${type} 价格计算超时!`);
}

async function clickAction(page, type) {
    // 同样逻辑找到那个正确的按钮点击
    const btnSelector = `xpath///button[contains(., '${type}') and not(@disabled)]`;
    const buttons = await page.$$(btnSelector);

    let targetBtn = null;
    for (const btn of buttons) {
        const txt = await page.evaluate(el => el.textContent, btn);
        if (txt.includes('($')) {
            targetBtn = btn;
            break;
        }
    }

    if (targetBtn) {
        // console.log(`   🖱️ 点击 '${type}' 按钮...`);
        await targetBtn.click();

        // console.log("   👀 检测 'Processing Trade' 提示框...");
        try {
            // 使用 . 而不是 text() 以匹配嵌套文本，并缩短超时以免卡太久
            await page.waitForSelector('xpath//*[contains(., "Processing Trade")]', { visible: true, timeout: 5000 });
            // console.log("   📦 ✅ 捕捉到交易处理弹窗！");
        } catch (e) {
            // 这是一个"软"错误，不应该通过抛出异常来阻断流程
            // console.warn("   ⚠️ 未检测到弹窗 (但这不一定代表失败，继续执行...)");
        }
    } else {
        throw new Error(`找不到可点击的 ${type} 交易按钮 (带金额的那种)`);
    }
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

main();
