/* 构建期布局数据（build-layout.js 生成，勿手改）：清单 + 索引 → 布局 / 连线，画布按它摆。
   指纹 5837138618457576（清单 + 页面索引）；输入 edb6e9fb05e45d40；引擎 0d6eedc7cae81d89；改页面或清单后重新构建。 */
window.画布构建 = {
  "版本": 2,
  "生成时间": "2026-12-17T16:56:54.436Z",
  "指纹": "5837138618457576",
  "cards": [
    {
      "x": 100,
      "y": 610,
      "w": 1440,
      "h": 900,
      "label": "示例 · 首页",
      "labelColor": "#F5222D",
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
      "labelColor": "#F5222D",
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
      "left": -20,
      "top": -380,
      "width": 3480,
      "height": 2700,
      "labelSpace": 210,
      "title": "示例流程",
      "titleColor": "orange",
      "titleNote": "",
      "titleNoteColor": "",
      "cardIdx": [
        0,
        4
      ]
    }
  ],
  "arrows": [
    {
      "left": 1534,
      "top": 558,
      "w": 369,
      "h": 514,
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
      },
      "color": "",
      "ring": false
    },
    {
      "left": 1534,
      "top": 1048,
      "w": 369,
      "h": 514,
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
      },
      "color": "",
      "ring": false
    },
    {
      "left": 1537,
      "top": 478,
      "w": 369,
      "h": 514,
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
      },
      "color": "",
      "ring": false
    },
    {
      "left": 1537,
      "top": 1128,
      "w": 369,
      "h": 514,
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
      },
      "color": "",
      "ring": false
    }
  ],
  "links": [
    {
      "from": "1-1",
      "to": "1-2.1",
      "text": "查看详情",
      "main": true,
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
      "cross": 0,
      "fallback": false,
      "auto": false,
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
      "cross": 0,
      "fallback": false,
      "auto": true,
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
      "cross": 0,
      "fallback": false,
      "auto": false,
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
      "cross": 0,
      "fallback": false,
      "auto": false,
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
      "w": 692,
      "h": 120
    },
    {
      "num": "1-1-b",
      "x": 100,
      "y": 1997,
      "w": 964,
      "h": 120
    },
    {
      "num": "1-2.1",
      "x": 1900,
      "y": 997,
      "w": 1404,
      "h": 120
    },
    {
      "num": "1-2.2",
      "x": 1900,
      "y": 2137,
      "w": 876,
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
