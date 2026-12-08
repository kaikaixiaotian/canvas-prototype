# releases/ —— 发布压缩包

这个目录放 `scripts/build-release.js` 打出来的 zip，发布到 GitHub Releases 当附件。
压缩包不进 git：`.gitignore` 忽略本目录下的 zip，只保留这份说明。

**打包**：仓库根目录执行 `node scripts/build-release.js`，得到 `canvas-prototype-<技能版本>.zip`
（版本号读自 `SKILL.md`；压缩包里是当前提交的全部已跟踪文件，顶层带 `canvas-prototype/` 文件夹）。

**发一个新版本**：
1. 提交全部改动（有已跟踪文件没提交时，脚本会拒绝打包）
2. `node scripts/build-release.js`
3. `git tag v<版本号> && git push origin v<版本号>`
4. `gh release create v<版本号> releases/canvas-prototype-<版本号>.zip --title "canvas-prototype <版本号>" --generate-notes`

**从 Release 安装**：到仓库的 Releases 页下载 `canvas-prototype-<版本号>.zip`，解压到
`~/.agents/skills/`（Windows 是 `C:\Users\<你的用户名>\.agents\skills\`）下即可，压缩包里
已经带 `canvas-prototype` 文件夹，不用改名。装完新开一个对话。
