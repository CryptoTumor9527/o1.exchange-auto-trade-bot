#!/bin/bash
echo "⚠️  正在强制关闭所有 Chrome 进程..."
pkill -a -i "Google Chrome"

echo "🚀 正在启动调试版 Chrome..."
echo "📂 用户数据目录: $HOME/chrome-bot-profile"
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222 --user-data-dir=$HOME/chrome-bot-profile
