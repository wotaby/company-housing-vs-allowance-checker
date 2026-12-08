import json, os, re, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def check(name, cond, info=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(info) if not cond else ''))
    if not cond: fails.append(name)
def calc(inp):
    js = "const H=require(%s);console.log(JSON.stringify(H.compute(%s)))" % (json.dumps(os.path.join(ROOT,'app.js')), json.dumps(inp))
    return json.loads(subprocess.check_output(['node','-e',js], text=True))
rd = lambda f: open(os.path.join(ROOT,f), encoding='utf-8').read()
base = dict(base=250000,bonus=500000,pref='東京都',area=25,selfPay=25000,initialA=0,qualified=True,allowance=30000,rentB=90000,initialB=360000,stayYears=2)
# T01
r = calc(base)
check('T01 inKindBase=33250', r['inKindBase']==33250, r['inKindBase'])
check('T01 inKindAddition=8250', r['inKindAddition']==8250, r['inKindAddition'])
check('T01 A beats B by >500k/yr', r['A']['annualFreeCash']-r['B']['annualFreeCash']>500000, (r['A']['annualFreeCash'],r['B']['annualFreeCash']))
check('T01 best=A', r['best']=='A')
check('T01 allowance take-home ratio 60-80%', 0.6<=r['allowanceReal']['ratio']<=0.8, r['allowanceReal'])
# T02
r = calc(dict(base, selfPay=35000))
check('T02 inKindAddition=0, no unit-price alert', r['inKindAddition']==0 and not any(a['id']=='unit-price' for a in r['alerts']))
# T03
r = calc(dict(base, selfPay=5000, rentalEq=20000, qualified=False))
check('T03 taxableBenefit=15000', r['taxableBenefit']==15000, r['taxableBenefit'])
check('T03 below-50 alert', any(a['id']=='below-50' for a in r['alerts']))
# T04
r = calc(dict(base, pref='大阪府', area=40, selfPay=20000))
check('T04 osaka inKindBase=32800, addition=12800', r['inKindBase']==32800 and r['inKindAddition']==12800, (r['inKindBase'],r['inKindAddition']))
# T05
r = calc(dict(base, allowance=0))
check('T05 B==C', r['B']['annualFreeCash']==r['C']['annualFreeCash'])
check('T05 ratio finite', r['allowanceReal']['ratio']==0)
# T06
r = calc(dict(base='', bonus=-5, area='', selfPay=-1, initialB=-3, allowance='', rentB=None, stayYears=0))
s = json.dumps(r)
check('T06 no NaN/Infinity/null numbers', 'NaN' not in s and 'Infinity' not in s and r['inputs']['stayYears']==1 and r['A']['annualFreeCash'] is not None)
# static / UI smoke
html, js, css = rd('index.html'), rd('app.js'), rd('style.css')
check('static: node --check app.js', subprocess.run(['node','--check',os.path.join(ROOT,'app.js')]).returncode==0)
check('static: no henachokoo', 'henachokoo' not in (html+js+css).lower())
check('static: no external http(s) deps', not re.search(r'(src|href)="https?://', html))
check('static: no X/twitter', not re.search(r'twitter|x\.com', (html+js).lower()))
check('static: storage key', 'company_housing_vs_allowance_checker_v1' in js)
check('static: disclaimer + 参考目安 badge', '免責' in html and '参考目安（2026年12月時点）' in html)
check('static: viewport meta', 'name="viewport"' in html)
ids = set(re.findall(r'\$\(\'(\w+)\'\)', js)) | set(re.findall(r"FIELDS = \[(.*?)\]", js, re.S) and re.findall(r"'(\w+)'", re.findall(r"FIELDS = \[(.*?)\]", js, re.S)[0]))
missing = [i for i in ids if 'id="%s"' % i not in html]
check('ui: all JS element ids exist in html', not missing, missing)
check('ui: reset+copy buttons', 'id="reset"' in html and 'id="copy"' in html)
print('ALL PASS' if not fails else 'FAILED: %s' % fails)
sys.exit(1 if fails else 0)
