// Run with: node --test tests/receipt.test.cjs
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script>\n([\s\S]*?)<\/script>/)[1];
const calculate = new Function(script.split('/* ============ STATE')[0] + '\nreturn calculate;')();
test('browser script parses', () => assert.doesNotThrow(() => new Function(script)));
const base = {svcCur:'BDT', paidCur:'BDT', items:[{qty:2,unit:100}], extra:true, usd:10, rate:100, taxPct:15, taxAmt:'', discount:100, cashout:true, paid:500, payRate:''};
const cases = [
  [
    "default rate",
    {},
    {
      "tax": 150,
      "gross": 1200,
      "subtotal": 1100,
      "totalWithTax": 1250,
      "cashout": 25,
      "finalTotal": 1275,
      "balance": 775,
      "status": "Partially Paid"
    }
  ],
  [
    "edited rate",
    {
      "taxPct": 7.5
    },
    {
      "tax": 75,
      "finalTotal": 1198.5
    }
  ],
  [
    "manual amount",
    {
      "taxAmt": 40
    },
    {
      "tax": 40,
      "manualTax": true,
      "finalTotal": 1162.8
    }
  ],
  [
    "manual zero",
    {
      "taxAmt": 0
    },
    {
      "tax": 0,
      "manualTax": true
    }
  ],
  [
    "zero rate",
    {
      "taxPct": 0
    },
    {
      "tax": 0
    }
  ],
  [
    "optional disabled",
    {
      "extra": false
    },
    {
      "tax": 0,
      "convertedUsd": 0,
      "gross": 200
    }
  ],
  [
    "currency mismatch",
    {
      "svcCur": "EUR"
    },
    {
      "tax": 0,
      "convertedUsd": 0,
      "gross": 200,
      "balance": null,
      "status": ""
    }
  ],
  [
    "cross currency",
    {
      "paidCur": "USD",
      "paid": 10,
      "payRate": 100
    },
    {
      "paidInS": 1000,
      "balance": 275
    }
  ],
  [
    "unconverted paid",
    {
      "paidCur": "USD",
      "paid": 10,
      "payRate": ""
    },
    {
      "paidInS": null,
      "balance": null
    }
  ],
  [
    "full payment",
    {
      "paid": 1275
    },
    {
      "balance": 0,
      "status": "Paid"
    }
  ],
  [
    "overpaid",
    {
      "paid": 1300
    },
    {
      "balance": -25,
      "status": "Paid"
    }
  ],
  [
    "fractional qty",
    {
      "items": [
        {
          "qty": 1.5,
          "unit": 34.52
        }
      ],
      "extra": false,
      "discount": 0,
      "cashout": false,
      "paid": 0
    },
    {
      "finalTotal": 51.78,
      "balance": 51.78
    }
  ],
  [
    "rounding",
    {
      "items": [
        {
          "qty": 1,
          "unit": 1.005
        }
      ],
      "extra": false,
      "discount": 0,
      "cashout": false,
      "paid": 0
    },
    {
      "finalTotal": 1.01
    }
  ],
  [
    "cashout off",
    {
      "cashout": false
    },
    {
      "cashout": 0,
      "finalTotal": 1250
    }
  ],
  [
    "discount fully offsets",
    {
      "extra": false,
      "discount": 200,
      "paid": 0,
      "cashout": false
    },
    {
      "finalTotal": 0,
      "balance": 0,
      "status": "Paid"
    }
  ],
  [
    "USD-only",
    {
      "items": [],
      "discount": 0,
      "cashout": false
    },
    {
      "gross": 1000,
      "tax": 150,
      "finalTotal": 1150
    }
  ],
  [
    "invalid negatives",
    {
      "items": [
        {
          "qty": -2,
          "unit": 5
        }
      ],
      "extra": false,
      "discount": -1,
      "paid": -1
    },
    {
      "gross": 0,
      "finalTotal": 0,
      "paidEntered": 0
    }
  ],
  [
    "precise FX",
    {
      "rate": 100.123,
      "taxPct": 5,
      "cashout": false,
      "discount": 0
    },
    {
      "convertedUsd": 1001.23,
      "tax": 50.06,
      "finalTotal": 1251.29
    }
  ]
];
for (const [name, overrides, expected] of cases) {
  test(name, () => {
    const result = calculate({...base, ...overrides});
    for (const [key, value] of Object.entries(expected)) assert.equal(result[key], value, key);
  });
}

test('service and expense rows never change ad spend tax', () => {
  const original = calculate(base);
  const changed = calculate({...base, items:[{desc:'Service',qty:4,unit:7000},{desc:'Expense',qty:1,unit:3000}]});
  assert.equal(changed.tax, original.tax);
  assert.equal(changed.tax, 150);
  assert.equal(changed.convertedUsd, 1000);
});
test('no ad spend means no tax, even with a manual override', () => {
  assert.equal(calculate({...base, usd:0, taxAmt:500}).tax, 0);
  assert.equal(calculate({...base, extra:false, taxAmt:500}).tax, 0);
});
test('manual ad spend tax does not scale with services or discounts', () => {
  const result = calculate({...base, taxAmt:40, items:[{qty:3,unit:8000}],discount:2000});
  assert.equal(result.tax, 40);
  assert.equal(result.gross, 25000);
  assert.equal(result.totalWithTax, 23040);
});

test('separate service and advertising totals reconcile with grand total', () => {
  const result = calculate({...base, items:[{qty:1,unit:6000}], usd:10, rate:150, taxPct:20, discount:0, cashout:false, paid:0});
  assert.equal(result.itemsTotal,6000);
  assert.equal(result.convertedUsd,1500);
  assert.equal(result.tax,300);
  assert.equal(result.advertisingTotal,1800);
  assert.equal(result.finalTotal,7800);
});
test('advertising total is zero when no ad spend is included', () => {
  assert.equal(calculate({...base,extra:false,taxAmt:100}).advertisingTotal,0);
});
test('summary applies discounts and cash-out only once', () => {
  const result = calculate({...base,taxAmt:40});
  assert.equal(result.advertisingTotal,1040);
  assert.equal(result.finalTotal,Math.round((result.itemsTotal+result.advertisingTotal-result.discount+result.cashout)*100)/100);
});
