/* 构建期产物（build-layout.js 生成，勿手改）：清单 + 索引 → 布局 / 连线，画布只读渲染。
   指纹 1927095333540722（清单 + 页面索引 + 实测尺寸）；输入 5172300c0f530b05；引擎 d4fc81f3be76a15c；改页面或清单后重新构建。 */
window.画布构建 = {
  "版本": 1,
  "生成时间": "2026-12-17T08:08:42.340Z",
  "指纹": "1927095333540722",
  "cards": [
    {
      "x": 100,
      "y": 610,
      "w": 1440,
      "h": 900,
      "label": "示例 · 首页",
      "labelColor": "rgb(245, 34, 45)",
      "src": "原型/示例-首页.html?canvas=1",
      "num": "1-1",
      "annot": false
    },
    {
      "x": 100,
      "y": 1710,
      "w": 1440,
      "h": 230,
      "label": "示例 · 交互标注",
      "labelColor": "rgb(245, 34, 45)",
      "src": "标注/示例-首页-标注.html?canvas=1",
      "num": "1-1-b",
      "annot": true
    },
    {
      "x": 1900,
      "y": 40,
      "w": 1440,
      "h": 900,
      "label": "示例 · 详情（自定义组件）",
      "labelColor": "",
      "src": "原型/示例-详情.html?canvas=1",
      "num": "1-2.1",
      "annot": false
    },
    {
      "x": 1900,
      "y": 1180,
      "w": 1440,
      "h": 900,
      "label": "示例 · 完成态",
      "labelColor": "",
      "src": "原型/示例-首页.html?scene=done&canvas=1",
      "num": "1-2.2",
      "annot": false
    }
  ],
  "frames": [
    {
      "html": "<div class=\"canvas-el group-frame\" id=\"group-9\" style=\"left: -20px; top: -380px; width: 3480px; height: 2700px; --group-label-space: 210px;\"><div class=\"group-frame-border\" style=\"top: 210px;\"></div><div class=\"group-frame-title\" style=\"color: orange;\">示例流程</div></div>",
      "cardIds": [
        "page-1",
        "page-2",
        "page-3",
        "page-4"
      ]
    }
  ],
  "arrows": [
    {
      "html": "<div class=\"canvas-el canvas-arrow\" id=\"flowArrow-5\" style=\"left: 1534px; top: 558px; width: 369px; height: 514px;\"><svg width=\"369\" height=\"514\" viewBox=\"0 0 369 514\" fill=\"none\" style=\"position:absolute;inset:0;overflow:visible;\">\n        <path class=\"arrow-line\" d=\" M12 502 L178 502 L178 502 L178 30 Q178 12 196 12 L357 12\" stroke=\"var(--accent)\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"></path>\n        <circle class=\"arrow-mark\" data-kind=\"dot\" cx=\"178\" cy=\"502\" r=\"5\" fill=\"var(--accent)\"></circle>\n        <path class=\"arrow-head\" d=\"M344 20 L357 12 L344 4 Z\" fill=\"var(--accent)\"></path>\n      </svg><div class=\"arrow-label\" style=\"left:241px;top:20px;width:100px;height:30px;\"><div>查看详情</div></div></div>",
      "arrow": {
        "path": " M12 502 L178 502 L178 502 L178 30 Q178 12 196 12 L357 12",
        "dashed": false,
        "auto": false,
        "marks": [
          {
            "x": 178,
            "y": 502,
            "r": 5,
            "kind": "dot"
          }
        ],
        "head": [
          344,
          20,
          357,
          12,
          344,
          4
        ],
        "label": {
          "x": 241,
          "y": 20,
          "w": 100,
          "h": 30,
          "rows": [
            "查看详情"
          ],
          "vertical": false,
          "side": 1,
          "onLine": false
        }
      }
    },
    {
      "html": "<div class=\"canvas-el canvas-arrow\" id=\"flowArrow-6\" style=\"left: 1534px; top: 1048px; width: 369px; height: 514px;\"><svg width=\"369\" height=\"514\" viewBox=\"0 0 369 514\" fill=\"none\" style=\"position:absolute;inset:0;overflow:visible;\">\n        <path class=\"arrow-line is-auto\" d=\" M12 12 L178 12 L178 12 L178 484 Q178 502 196 502 L357 502\" stroke=\"var(--accent)\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"></path>\n        \n        <path class=\"arrow-head\" d=\"M344 510 L357 502 L344 494 Z\" fill=\"var(--accent)\"></path>\n      </svg><div class=\"arrow-label\" style=\"left:241px;top:434px;width:100px;height:60px;\"><div>提交后自</div><div>动进入</div></div></div>",
      "arrow": {
        "path": " M12 12 L178 12 L178 12 L178 484 Q178 502 196 502 L357 502",
        "dashed": false,
        "auto": true,
        "marks": [],
        "head": [
          344,
          510,
          357,
          502,
          344,
          494
        ],
        "label": {
          "x": 241,
          "y": 434,
          "w": 100,
          "h": 60,
          "rows": [
            "提交后自",
            "动进入"
          ],
          "vertical": false,
          "side": -1,
          "onLine": false
        }
      }
    },
    {
      "html": "<div class=\"canvas-el canvas-arrow\" id=\"flowArrow-7\" style=\"left: 1537px; top: 478px; width: 369px; height: 514px;\"><svg width=\"369\" height=\"514\" viewBox=\"0 0 369 514\" fill=\"none\" style=\"position:absolute;inset:0;overflow:visible;\">\n        <path class=\"arrow-line\" d=\" M357 12 L105 12 Q87 12 87 30 L87 484 Q87 502 69 502 L12 502\" stroke=\"var(--accent)\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"></path>\n        \n        <path class=\"arrow-head\" d=\"M25 494 L12 502 L25 510 Z\" fill=\"var(--accent)\"></path>\n      </svg><div class=\"arrow-label is-vertical\" style=\"left:45px;top:366px;width:34px;height:120px;\"><div class=\"arrow-col\" style=\"left:0px;\"><div>返</div><div>回</div><div>首</div><div>页</div></div></div></div>",
      "arrow": {
        "path": " M357 12 L105 12 Q87 12 87 30 L87 484 Q87 502 69 502 L12 502",
        "dashed": false,
        "auto": false,
        "marks": [],
        "head": [
          25,
          494,
          12,
          502,
          25,
          510
        ],
        "label": {
          "x": 45,
          "y": 366,
          "w": 34,
          "h": 120,
          "rows": [
            "返回首页"
          ],
          "vertical": true,
          "side": -1,
          "onLine": false
        }
      }
    },
    {
      "html": "<div class=\"canvas-el canvas-arrow\" id=\"flowArrow-8\" style=\"left: 1537px; top: 1128px; width: 369px; height: 514px;\"><svg width=\"369\" height=\"514\" viewBox=\"0 0 369 514\" fill=\"none\" style=\"position:absolute;inset:0;overflow:visible;\">\n        <path class=\"arrow-line\" d=\" M357 502 L105 502 Q87 502 87 484 L87 30 Q87 12 69 12 L12 12\" stroke=\"var(--accent)\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"></path>\n        \n        <path class=\"arrow-head\" d=\"M25 4 L12 12 L25 20 Z\" fill=\"var(--accent)\"></path>\n      </svg><div class=\"arrow-label is-vertical\" style=\"left:45px;top:28px;width:34px;height:120px;\"><div class=\"arrow-col\" style=\"left:0px;\"><div>返</div><div>回</div><div>首</div><div>页</div></div></div></div>",
      "arrow": {
        "path": " M357 502 L105 502 Q87 502 87 484 L87 30 Q87 12 69 12 L12 12",
        "dashed": false,
        "auto": false,
        "marks": [],
        "head": [
          25,
          4,
          12,
          12,
          25,
          20
        ],
        "label": {
          "x": 45,
          "y": 28,
          "w": 34,
          "h": 120,
          "rows": [
            "返回首页"
          ],
          "vertical": true,
          "side": -1,
          "onLine": false
        }
      }
    }
  ],
  "links": [
    {
      "from": "1-1",
      "to": "1-2.1",
      "text": "查看详情",
      "main": true,
      "auto": false,
      "pts": [
        [
          1546,
          1060
        ],
        [
          1712,
          1060
        ],
        [
          1712,
          570
        ],
        [
          1891,
          570
        ]
      ],
      "bends": 2,
      "exit": {
        "side": "r",
        "p": [
          1546,
          1060
        ]
      },
      "entry": {
        "side": "l",
        "p": [
          1891,
          570
        ]
      },
      "cross": 0,
      "fallback": false,
      "marks": [
        {
          "kind": "dot",
          "p": [
            1712,
            1060
          ]
        }
      ],
      "events": [],
      "label": {
        "x": 1775,
        "y": 578,
        "w": 100,
        "h": 30,
        "rows": [
          "查看详情"
        ],
        "vertical": false,
        "side": 1,
        "onLine": false
      }
    },
    {
      "from": "1-1",
      "to": "1-2.2",
      "text": "提交后自动进入",
      "main": false,
      "auto": true,
      "pts": [
        [
          1546,
          1060
        ],
        [
          1712,
          1060
        ],
        [
          1712,
          1550
        ],
        [
          1891,
          1550
        ]
      ],
      "bends": 2,
      "exit": {
        "side": "r",
        "p": [
          1546,
          1060
        ]
      },
      "entry": {
        "side": "l",
        "p": [
          1891,
          1550
        ]
      },
      "cross": 0,
      "fallback": false,
      "marks": [],
      "events": [],
      "label": {
        "x": 1775,
        "y": 1482,
        "w": 100,
        "h": 60,
        "rows": [
          "提交后自",
          "动进入"
        ],
        "vertical": false,
        "side": -1,
        "onLine": false
      }
    },
    {
      "from": "1-2.1",
      "to": "1-1",
      "text": "返回首页",
      "main": false,
      "auto": false,
      "pts": [
        [
          1894,
          490
        ],
        [
          1624,
          490
        ],
        [
          1624,
          980
        ],
        [
          1549,
          980
        ]
      ],
      "bends": 2,
      "exit": {
        "side": "l",
        "p": [
          1894,
          490
        ]
      },
      "entry": {
        "side": "r",
        "p": [
          1549,
          980
        ]
      },
      "cross": 0,
      "fallback": false,
      "marks": [],
      "events": [],
      "label": {
        "x": 1582,
        "y": 844,
        "w": 34,
        "h": 120,
        "rows": [
          "返回首页"
        ],
        "vertical": true,
        "side": -1,
        "onLine": false
      }
    },
    {
      "from": "1-2.2",
      "to": "1-1",
      "text": "返回首页",
      "main": false,
      "auto": false,
      "pts": [
        [
          1894,
          1630
        ],
        [
          1624,
          1630
        ],
        [
          1624,
          1140
        ],
        [
          1549,
          1140
        ]
      ],
      "bends": 2,
      "exit": {
        "side": "l",
        "p": [
          1894,
          1630
        ]
      },
      "entry": {
        "side": "r",
        "p": [
          1549,
          1140
        ]
      },
      "cross": 0,
      "fallback": false,
      "marks": [],
      "events": [],
      "label": {
        "x": 1582,
        "y": 1156,
        "w": 34,
        "h": 120,
        "rows": [
          "返回首页"
        ],
        "vertical": true,
        "side": -1,
        "onLine": false
      }
    }
  ],
  "mainTitle": null,
  "marks": [
    {
      "kind": "dot",
      "p": [
        1712,
        1060
      ],
      "r": 5
    }
  ],
  "names": [
    {
      "num": "1-1",
      "x": 100,
      "y": 1567,
      "w": 648,
      "h": 120
    },
    {
      "num": "1-1-b",
      "x": 100,
      "y": 1997,
      "w": 920,
      "h": 120
    },
    {
      "num": "1-2.1",
      "x": 1900,
      "y": 997,
      "w": 1368,
      "h": 120
    },
    {
      "num": "1-2.2",
      "x": 1900,
      "y": 2137,
      "w": 832,
      "h": 120
    }
  ],
  "units": [
    {
      "x": 100,
      "y": 610,
      "w": 1440,
      "h": 1370
    },
    {
      "x": 1900,
      "y": 40,
      "w": 1440,
      "h": 940
    },
    {
      "x": 1900,
      "y": 1180,
      "w": 1440,
      "h": 940
    },
    {
      "x": -20,
      "y": -380,
      "w": 3480,
      "h": 210
    }
  ],
  "laidOut": {
    "示例-首页.html": {
      "w": 1440,
      "h": 900
    },
    "示例-详情.html": {
      "w": 1440,
      "h": 900
    }
  },
  "annotH": {
    "示例-首页-标注.html": 230
  }
};
