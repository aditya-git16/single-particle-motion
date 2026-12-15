//! Arithmetic in x, y, z, r and t, parsed once into a tree and evaluated in f64.
//! Only the operators and functions listed here exist, so a formula cannot run code.
pub const NAMES: [&str; 5] = ["x", "y", "z", "r", "t"];
type One = fn(f64) -> f64;
type Two = fn(f64, f64) -> f64;
/// Function name, TeX operator (empty for a special form) and implementation.
const ONE: [(&str, &str, One); 17] = [
    ("sin", r"\sin", f64::sin),
    ("cos", r"\cos", f64::cos),
    ("tan", r"\tan", f64::tan),
    ("asin", r"\arcsin", f64::asin),
    ("acos", r"\arccos", f64::acos),
    ("atan", r"\arctan", f64::atan),
    ("sinh", r"\sinh", f64::sinh),
    ("cosh", r"\cosh", f64::cosh),
    ("tanh", r"\tanh", f64::tanh),
    ("ln", r"\ln", f64::ln),
    ("log10", r"\log_{10}", f64::log10),
    ("exp", r"\exp", f64::exp),
    ("sign", r"\operatorname{sgn}", sign),
    ("step", r"\Theta", step),
    ("sqrt", "", f64::sqrt),
    ("abs", "", f64::abs),
    ("sech", r"\operatorname{sech}", sech),
];
const TWO: [(&str, &str, Two); 3] = [
    ("min", r"\min", f64::min),
    ("max", r"\max", f64::max),
    ("atan2", r"\operatorname{atan2}", f64::atan2),
];
fn sign(x: f64) -> f64 {
    if x == 0. {
        0.
    } else {
        x.signum()
    }
}
fn step(x: f64) -> f64 {
    (x >= 0.) as u8 as f64
}
fn sech(x: f64) -> f64 {
    1. / x.cosh()
}

#[derive(Clone, Debug)]
pub enum Node {
    Num(f64),
    Const(f64, &'static str),
    Var(usize),
    Neg(Box<Node>),
    Bin(char, Box<Node>, Box<Node>),
    One(usize, Box<Node>),
    Two(usize, Box<Node>, Box<Node>),
}
use Node::*;
impl Node {
    /// v holds x, y, z, r in metres and t in microseconds.
    pub fn eval(&self, v: &[f64; 5]) -> f64 {
        match self {
            Num(n) | Const(n, _) => *n,
            Var(i) => v[*i],
            Neg(a) => -a.eval(v),
            Bin(op, a, b) => {
                let a = a.eval(v);
                match (op, &**b) {
                    ('^', Num(n)) if n.fract() == 0. && n.abs() <= 64. => a.powi(*n as i32),
                    ('+', b) => a + b.eval(v),
                    ('-', b) => a - b.eval(v),
                    ('*', b) => a * b.eval(v),
                    ('/', b) => a / b.eval(v),
                    (_, b) => a.powf(b.eval(v)),
                }
            }
            One(i, a) => ONE[*i].2(a.eval(v)),
            Two(i, a, b) => TWO[*i].2(a.eval(v), b.eval(v)),
        }
    }
    pub fn uses(&self, i: usize) -> bool {
        match self {
            Num(_) | Const(..) => false,
            Var(j) => i == *j,
            Neg(a) | One(_, a) => a.uses(i),
            Bin(_, a, b) | Two(_, a, b) => a.uses(i) || b.uses(i),
        }
    }
    fn rank(&self) -> u8 {
        match self {
            Num(n) if *n < 0. => 1,
            Num(n) if *n != 0. && !(1e-3..1e5).contains(n) => 2,
            Bin('+' | '-', ..) | Neg(_) => 1,
            Bin('*', ..) => 2,
            Bin('^', ..) => 3,
            _ => 4,
        }
    }
    fn wrap(&self, least: u8) -> String {
        if self.rank() < least {
            format!(r"\left({}\right)", self.tex())
        } else {
            self.tex()
        }
    }
    pub fn tex(&self) -> String {
        match self {
            Num(n) if self.rank() != 2 => n.to_string(),
            Num(n) => {
                let s = format!("{n:e}");
                let (m, e) = s.split_once('e').unwrap();
                format!(r"{m}\times 10^{{{e}}}")
            }
            Const(_, s) => s.to_string(),
            Var(i) => NAMES[*i].into(),
            Neg(a) => format!("-{}", a.wrap(2)),
            Bin('/', a, b) => format!(r"\frac{{{}}}{{{}}}", a.tex(), b.tex()),
            Bin('^', a, b) => format!("{}^{{{}}}", a.wrap(4), b.tex()),
            Bin('*', a, b) => {
                // A number after a product needs a dot, or the digits run together.
                let mut first = &**b;
                while let Bin('*' | '^', a, _) = first {
                    first = a
                }
                let gap = if matches!(first, Num(_)) {
                    r"\cdot "
                } else {
                    r"\,"
                };
                // A leading sign needs no brackets: (-2) x reads as -2 x.
                let lead = if matches!(**a, Neg(_)) {
                    a.tex()
                } else {
                    a.wrap(2)
                };
                format!("{lead}{gap}{}", b.wrap(2))
            }
            Bin(op, a, b) => format!("{}{op}{}", a.tex(), b.wrap(if *op == '-' { 2 } else { 1 })),
            One(i, a) => match ONE[*i].0 {
                "sqrt" => format!(r"\sqrt{{{}}}", a.tex()),
                "abs" => format!(r"\left|{}\right|", a.tex()),
                _ => format!(r"{}\left({}\right)", ONE[*i].1, a.tex()),
            },
            Two(i, a, b) => format!(r"{}\left({},{}\right)", TWO[*i].1, a.tex(), b.tex()),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
enum Token {
    Number(f64),
    Name(String),
    Sign(char),
}
fn tokens(text: &str) -> Result<Vec<Token>, String> {
    let c: Vec<char> = text.chars().collect();
    if c.len() > 400 {
        return Err("Use at most 400 characters".into());
    }
    let mut out = vec![];
    let mut i = 0;
    let digit = |i: usize| c.get(i).is_some_and(char::is_ascii_digit);
    while i < c.len() {
        let start = i;
        match c[i] {
            ch if ch.is_whitespace() => i += 1,
            ch if ch.is_ascii_digit() || ch == '.' => {
                while digit(i) || c.get(i) == Some(&'.') {
                    i += 1
                }
                if matches!(c.get(i), Some('e' | 'E')) {
                    let signed = matches!(c.get(i + 1), Some('+' | '-' | '−')) as usize;
                    if digit(i + 1 + signed) {
                        i += 1 + signed;
                        while digit(i) {
                            i += 1
                        }
                    }
                }
                let s: String = c[start..i].iter().collect::<String>().replace('−', "-");
                let n: f64 = s.parse().map_err(|_| format!("“{s}” is not a number"))?;
                if !n.is_finite() {
                    return Err(format!("“{s}” is too large"));
                }
                out.push(Token::Number(n));
            }
            'π' => {
                out.push(Token::Name("pi".into()));
                i += 1
            }
            ch if ch.is_ascii_alphabetic() => {
                while c.get(i).is_some_and(char::is_ascii_alphanumeric) {
                    i += 1
                }
                let s: String = c[start..i].iter().collect();
                out.push(Token::Name(s.to_lowercase()));
            }
            '*' if c.get(i + 1) == Some(&'*') => {
                out.push(Token::Sign('^'));
                i += 2
            }
            ch => {
                out.push(Token::Sign(match ch {
                    '−' => '-',
                    '×' | '·' => '*',
                    '+' | '-' | '*' | '/' | '^' | '(' | ')' | ',' => ch,
                    _ => return Err(format!("“{ch}” is not allowed here")),
                }));
                i += 1
            }
        }
    }
    Ok(out)
}

struct Parser {
    t: Vec<Token>,
    i: usize,
    depth: u32,
}
impl Parser {
    fn take(&mut self, ch: char) -> bool {
        let hit = self.t.get(self.i) == Some(&Token::Sign(ch));
        self.i += hit as usize;
        hit
    }
    fn expect(&mut self, ch: char) -> Result<(), String> {
        if self.take(ch) {
            Ok(())
        } else {
            Err(format!("A “{ch}” is missing"))
        }
    }
    fn sum(&mut self) -> Result<Node, String> {
        self.depth += 1;
        if self.depth > 40 {
            return Err("Too many nested brackets".into());
        }
        let mut a = self.product()?;
        loop {
            let op = match () {
                _ if self.take('+') => '+',
                _ if self.take('-') => '-',
                _ => break,
            };
            a = Bin(op, a.into(), self.product()?.into())
        }
        self.depth -= 1;
        Ok(a)
    }
    fn product(&mut self) -> Result<Node, String> {
        let mut a = self.signed()?;
        loop {
            let next = self.t.get(self.i).cloned();
            let op = match next {
                _ if self.take('*') => '*',
                _ if self.take('/') => '/',
                // 2x, 2 sin(t) and (x)(y) are products.
                Some(Token::Number(_) | Token::Name(_) | Token::Sign('(')) => '*',
                _ => return Ok(a),
            };
            a = Bin(op, a.into(), self.signed()?.into())
        }
    }
    fn signed(&mut self) -> Result<Node, String> {
        // A loop, so that a long run of signs cannot exhaust the stack.
        let mut negative = false;
        loop {
            if self.take('-') {
                negative = !negative
            } else if !self.take('+') {
                break;
            }
        }
        let a = self.power()?;
        Ok(if negative { Neg(a.into()) } else { a })
    }
    fn power(&mut self) -> Result<Node, String> {
        let a = self.atom()?;
        if !self.take('^') {
            return Ok(a);
        }
        self.depth += 1;
        if self.depth > 40 {
            return Err("Too many nested powers".into());
        }
        let b = self.signed()?;
        self.depth -= 1;
        Ok(Bin('^', a.into(), b.into()))
    }
    fn atom(&mut self) -> Result<Node, String> {
        let token = self.t.get(self.i).cloned();
        self.i += 1;
        match token {
            Some(Token::Number(n)) => Ok(Num(n)),
            Some(Token::Sign('(')) => {
                let a = self.sum()?;
                self.expect(')')?;
                Ok(a)
            }
            Some(Token::Name(s)) => {
                if let Some(i) = NAMES.iter().position(|n| *n == s) {
                    return Ok(Var(i));
                }
                if s == "pi" {
                    return Ok(Const(std::f64::consts::PI, r"\pi "));
                }
                if s == "e" {
                    return Ok(Const(std::f64::consts::E, r"\mathrm e"));
                }
                let one = ONE.iter().position(|f| f.0 == s);
                let two = TWO.iter().position(|f| f.0 == s);
                if one.is_none() && two.is_none() {
                    return Err(format!("“{s}” is not a known name"));
                }
                if !self.take('(') {
                    return Err(format!("Write {s}(…) with brackets"));
                }
                let a = self.sum()?.into();
                let call = match (one, two) {
                    (Some(i), _) => One(i, a),
                    (_, Some(i)) => {
                        self.expect(',')?;
                        Two(i, a, self.sum()?.into())
                    }
                    _ => unreachable!(),
                };
                self.expect(')')?;
                Ok(call)
            }
            Some(Token::Sign(ch)) => Err(format!("A value is missing before “{ch}”")),
            None => Err("The formula is incomplete".into()),
        }
    }
}
pub fn parse(text: &str) -> Result<Node, String> {
    let t = tokens(text)?;
    if t.is_empty() {
        return Err("Enter a number or a formula, such as 0".into());
    }
    let mut p = Parser { t, i: 0, depth: 0 };
    let node = p.sum()?;
    match p.t.get(p.i) {
        None => Ok(node),
        Some(Token::Sign(ch)) => Err(format!("Unexpected “{ch}”")),
        Some(_) => Err("The formula is incomplete".into()),
    }
}
