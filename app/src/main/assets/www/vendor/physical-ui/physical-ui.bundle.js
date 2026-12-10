var K2 = Object.defineProperty;
var Dd = (i) => {
  throw TypeError(i);
};
var Q2 = (i, n, l) => n in i ? K2(i, n, { enumerable: !0, configurable: !0, writable: !0, value: l }) : i[n] = l;
var q = (i, n, l) => Q2(i, typeof n != "symbol" ? n + "" : n, l), Ud = (i, n, l) => n.has(i) || Dd("Cannot " + l), Bv = (i, n) => Object(n) !== n ? Dd('Cannot use the "in" operator on this value') : i.has(n), T = (i, n, l) => (Ud(i, n, "read from private field"), l ? l.call(i) : n.get(i)), ne = (i, n, l) => n.has(i) ? Dd("Cannot add the same private member more than once") : n instanceof WeakSet ? n.add(i) : n.set(i, l), ce = (i, n, l, s) => (Ud(i, n, "write to private field"), s ? s.call(i, l) : n.set(i, l), l), Y = (i, n, l) => (Ud(i, n, "access private method"), l);
var $d = { exports: {} }, is = {};
/**
 * @license React
 * react-jsx-runtime.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var qv;
function Z2() {
  if (qv) return is;
  qv = 1;
  var i = Symbol.for("react.transitional.element"), n = Symbol.for("react.fragment");
  function l(s, c, f) {
    var d = null;
    if (f !== void 0 && (d = "" + f), c.key !== void 0 && (d = "" + c.key), "key" in c) {
      f = {};
      for (var m in c)
        m !== "key" && (f[m] = c[m]);
    } else f = c;
    return c = f.ref, {
      $$typeof: i,
      type: s,
      key: d,
      ref: c !== void 0 ? c : null,
      props: f
    };
  }
  return is.Fragment = n, is.jsx = l, is.jsxs = l, is;
}
var Hv;
function P2() {
  return Hv || (Hv = 1, $d.exports = Z2()), $d.exports;
}
var ie = P2(), Ld = { exports: {} }, fe = {};
/**
 * @license React
 * react.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var jv;
function J2() {
  if (jv) return fe;
  jv = 1;
  var i = Symbol.for("react.transitional.element"), n = Symbol.for("react.portal"), l = Symbol.for("react.fragment"), s = Symbol.for("react.strict_mode"), c = Symbol.for("react.profiler"), f = Symbol.for("react.consumer"), d = Symbol.for("react.context"), m = Symbol.for("react.forward_ref"), v = Symbol.for("react.suspense"), w = Symbol.for("react.memo"), b = Symbol.for("react.lazy"), y = Symbol.for("react.activity"), x = Symbol.for("react.view_transition"), O = Symbol.iterator;
  function D(g) {
    return g === null || typeof g != "object" ? null : (g = O && g[O] || g["@@iterator"], typeof g == "function" ? g : null);
  }
  var j = {
    isMounted: function() {
      return !1;
    },
    enqueueForceUpdate: function() {
    },
    enqueueReplaceState: function() {
    },
    enqueueSetState: function() {
    }
  }, G = Object.assign, X = {};
  function P(g, E, U) {
    this.props = g, this.context = E, this.refs = X, this.updater = U || j;
  }
  P.prototype.isReactComponent = {}, P.prototype.setState = function(g, E) {
    if (typeof g != "object" && typeof g != "function" && g != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, g, E, "setState");
  }, P.prototype.forceUpdate = function(g) {
    this.updater.enqueueForceUpdate(this, g, "forceUpdate");
  };
  function de() {
  }
  de.prototype = P.prototype;
  function ue(g, E, U) {
    this.props = g, this.context = E, this.refs = X, this.updater = U || j;
  }
  var Ee = ue.prototype = new de();
  Ee.constructor = ue, G(Ee, P.prototype), Ee.isPureReactComponent = !0;
  var Me = Array.isArray;
  function se() {
  }
  var pe = { H: null, A: null, T: null, S: null }, tt = Object.prototype.hasOwnProperty;
  function ot(g, E, U) {
    var k = U.ref;
    return {
      $$typeof: i,
      type: g,
      key: E,
      ref: k !== void 0 ? k : null,
      props: U
    };
  }
  function nt(g, E) {
    return ot(g.type, E, g.props);
  }
  function Je(g) {
    return typeof g == "object" && g !== null && g.$$typeof === i;
  }
  function it(g) {
    var E = { "=": "=0", ":": "=2" };
    return "$" + g.replace(/[=:]/g, function(U) {
      return E[U];
    });
  }
  var Vt = /\/+/g;
  function Ge(g, E) {
    return typeof g == "object" && g !== null && g.key != null ? it("" + g.key) : E.toString(36);
  }
  function Q(g) {
    switch (g.status) {
      case "fulfilled":
        return g.value;
      case "rejected":
        throw g.reason;
      default:
        switch (typeof g.status == "string" ? g.then(se, se) : (g.status = "pending", g.then(
          function(E) {
            g.status === "pending" && (g.status = "fulfilled", g.value = E);
          },
          function(E) {
            g.status === "pending" && (g.status = "rejected", g.reason = E);
          }
        )), g.status) {
          case "fulfilled":
            return g.value;
          case "rejected":
            throw g.reason;
        }
    }
    throw g;
  }
  function le(g, E, U, k, V) {
    var F = typeof g;
    (F === "undefined" || F === "boolean") && (g = null);
    var Z = !1;
    if (g === null) Z = !0;
    else
      switch (F) {
        case "bigint":
        case "string":
        case "number":
          Z = !0;
          break;
        case "object":
          switch (g.$$typeof) {
            case i:
            case n:
              Z = !0;
              break;
            case b:
              return Z = g._init, le(
                Z(g._payload),
                E,
                U,
                k,
                V
              );
          }
      }
    if (Z)
      return V = V(g), Z = k === "" ? "." + Ge(g, 0) : k, Me(V) ? (U = "", Z != null && (U = Z.replace(Vt, "$&/") + "/"), le(V, E, U, "", function($e) {
        return $e;
      })) : V != null && (Je(V) && (V = nt(
        V,
        U + (V.key == null || g && g.key === V.key ? "" : ("" + V.key).replace(
          Vt,
          "$&/"
        ) + "/") + Z
      )), E.push(V)), 1;
    Z = 0;
    var B = k === "" ? "." : k + ":";
    if (Me(g))
      for (var ee = 0; ee < g.length; ee++)
        k = g[ee], F = B + Ge(k, ee), Z += le(
          k,
          E,
          U,
          F,
          V
        );
    else if (ee = D(g), typeof ee == "function")
      for (g = ee.call(g), ee = 0; !(k = g.next()).done; )
        k = k.value, F = B + Ge(k, ee++), Z += le(
          k,
          E,
          U,
          F,
          V
        );
    else if (F === "object") {
      if (typeof g.then == "function")
        return le(
          Q(g),
          E,
          U,
          k,
          V
        );
      throw E = String(g), Error(
        "Objects are not valid as a React child (found: " + (E === "[object Object]" ? "object with keys {" + Object.keys(g).join(", ") + "}" : E) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return Z;
  }
  function re(g, E, U) {
    if (g == null) return g;
    var k = [], V = 0;
    return le(g, k, "", "", function(F) {
      return E.call(U, F, V++);
    }), k;
  }
  function _e(g) {
    if (g._status === -1) {
      var E = g._result, U = E();
      U.then(
        function(k) {
          (g._status === 0 || g._status === -1) && (g._status = 1, g._result = k, U.status === void 0 && (U.status = "fulfilled", U.value = k));
        },
        function(k) {
          (g._status === 0 || g._status === -1) && (g._status = 2, g._result = k, U.status === void 0 && (U.status = "rejected", U.reason = k));
        }
      ), g._status === -1 && (g._status = 0, g._result = U);
    }
    if (g._status === 1) return g._result.default;
    throw g._result;
  }
  var ye = typeof reportError == "function" ? reportError : function(g) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var E = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof g == "object" && g !== null && typeof g.message == "string" ? String(g.message) : String(g),
        error: g
      });
      if (!window.dispatchEvent(E)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", g);
      return;
    }
    console.error(g);
  };
  function yt(g) {
    var E = pe.T, U = {};
    U.types = E !== null ? E.types : null, pe.T = U;
    try {
      var k = g(), V = pe.S;
      V !== null && V(U, k), typeof k == "object" && k !== null && typeof k.then == "function" && k.then(se, ye);
    } catch (F) {
      ye(F);
    } finally {
      E !== null && U.types !== null && (E.types = U.types), pe.T = E;
    }
  }
  function vt(g) {
    var E = pe.T;
    if (E !== null) {
      var U = E.types;
      U === null ? E.types = [g] : U.indexOf(g) === -1 && U.push(g);
    } else yt(vt.bind(null, g));
  }
  var Ot = {
    map: re,
    forEach: function(g, E, U) {
      re(
        g,
        function() {
          E.apply(this, arguments);
        },
        U
      );
    },
    count: function(g) {
      var E = 0;
      return re(g, function() {
        E++;
      }), E;
    },
    toArray: function(g) {
      return re(g, function(E) {
        return E;
      }) || [];
    },
    only: function(g) {
      if (!Je(g))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return g;
    }
  };
  return fe.Activity = y, fe.Children = Ot, fe.Component = P, fe.Fragment = l, fe.Profiler = c, fe.PureComponent = ue, fe.StrictMode = s, fe.Suspense = v, fe.ViewTransition = x, fe.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = pe, fe.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(g) {
      return pe.H.useMemoCache(g);
    }
  }, fe.addTransitionType = vt, fe.cache = function(g) {
    return function() {
      return g.apply(null, arguments);
    };
  }, fe.cacheSignal = function() {
    return null;
  }, fe.cloneElement = function(g, E, U) {
    if (g == null)
      throw Error(
        "The argument must be a React element, but you passed " + g + "."
      );
    var k = G({}, g.props), V = g.key;
    if (E != null)
      for (F in E.key !== void 0 && (V = "" + E.key), E)
        !tt.call(E, F) || F === "key" || F === "__self" || F === "__source" || F === "ref" && E.ref === void 0 || (k[F] = E[F]);
    var F = arguments.length - 2;
    if (F === 1) k.children = U;
    else if (1 < F) {
      for (var Z = Array(F), B = 0; B < F; B++)
        Z[B] = arguments[B + 2];
      k.children = Z;
    }
    return ot(g.type, V, k);
  }, fe.createContext = function(g) {
    return g = {
      $$typeof: d,
      _currentValue: g,
      _currentValue2: g,
      _threadCount: 0,
      Provider: null,
      Consumer: null
    }, g.Provider = g, g.Consumer = {
      $$typeof: f,
      _context: g
    }, g;
  }, fe.createElement = function(g, E, U) {
    var k, V = {}, F = null;
    if (E != null)
      for (k in E.key !== void 0 && (F = "" + E.key), E)
        tt.call(E, k) && k !== "key" && k !== "__self" && k !== "__source" && (V[k] = E[k]);
    var Z = arguments.length - 2;
    if (Z === 1) V.children = U;
    else if (1 < Z) {
      for (var B = Array(Z), ee = 0; ee < Z; ee++)
        B[ee] = arguments[ee + 2];
      V.children = B;
    }
    if (g && g.defaultProps)
      for (k in Z = g.defaultProps, Z)
        V[k] === void 0 && (V[k] = Z[k]);
    return ot(g, F, V);
  }, fe.createRef = function() {
    return { current: null };
  }, fe.forwardRef = function(g) {
    return { $$typeof: m, render: g };
  }, fe.isValidElement = Je, fe.lazy = function(g) {
    return {
      $$typeof: b,
      _payload: { _status: -1, _result: g },
      _init: _e
    };
  }, fe.memo = function(g, E) {
    return {
      $$typeof: w,
      type: g,
      compare: E === void 0 ? null : E
    };
  }, fe.startTransition = yt, fe.unstable_useCacheRefresh = function() {
    return pe.H.useCacheRefresh();
  }, fe.use = function(g) {
    return pe.H.use(g);
  }, fe.useActionState = function(g, E, U) {
    return pe.H.useActionState(g, E, U);
  }, fe.useCallback = function(g, E) {
    return pe.H.useCallback(g, E);
  }, fe.useContext = function(g) {
    return pe.H.useContext(g);
  }, fe.useDebugValue = function() {
  }, fe.useDeferredValue = function(g, E) {
    return pe.H.useDeferredValue(g, E);
  }, fe.useEffect = function(g, E) {
    return pe.H.useEffect(g, E);
  }, fe.useEffectEvent = function(g) {
    return pe.H.useEffectEvent(g);
  }, fe.useId = function() {
    return pe.H.useId();
  }, fe.useImperativeHandle = function(g, E, U) {
    return pe.H.useImperativeHandle(g, E, U);
  }, fe.useInsertionEffect = function(g, E) {
    return pe.H.useInsertionEffect(g, E);
  }, fe.useLayoutEffect = function(g, E) {
    return pe.H.useLayoutEffect(g, E);
  }, fe.useMemo = function(g, E) {
    return pe.H.useMemo(g, E);
  }, fe.useOptimistic = function(g, E) {
    return pe.H.useOptimistic(g, E);
  }, fe.useReducer = function(g, E, U) {
    return pe.H.useReducer(g, E, U);
  }, fe.useRef = function(g) {
    return pe.H.useRef(g);
  }, fe.useState = function(g) {
    return pe.H.useState(g);
  }, fe.useSyncExternalStore = function(g, E, U) {
    return pe.H.useSyncExternalStore(
      g,
      E,
      U
    );
  }, fe.useTransition = function() {
    return pe.H.useTransition();
  }, fe.version = "19.3.1", fe;
}
var Yv;
function Fh() {
  return Yv || (Yv = 1, Ld.exports = J2()), Ld.exports;
}
var kt = Fh(), kd = { exports: {} }, as = {}, Gd = { exports: {} }, Vd = {};
/**
 * @license React
 * scheduler.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Fv;
function W2() {
  return Fv || (Fv = 1, (function(i) {
    function n(Q, le) {
      var re = Q.length;
      Q.push(le);
      e: for (; 0 < re; ) {
        var _e = re - 1 >>> 1, ye = Q[_e];
        if (0 < c(ye, le))
          Q[_e] = le, Q[re] = ye, re = _e;
        else break e;
      }
    }
    function l(Q) {
      return Q.length === 0 ? null : Q[0];
    }
    function s(Q) {
      if (Q.length === 0) return null;
      var le = Q[0], re = Q.pop();
      if (re !== le) {
        Q[0] = re;
        e: for (var _e = 0, ye = Q.length, yt = ye >>> 1; _e < yt; ) {
          var vt = 2 * (_e + 1) - 1, Ot = Q[vt], g = vt + 1, E = Q[g];
          if (0 > c(Ot, re))
            g < ye && 0 > c(E, Ot) ? (Q[_e] = E, Q[g] = re, _e = g) : (Q[_e] = Ot, Q[vt] = re, _e = vt);
          else if (g < ye && 0 > c(E, re))
            Q[_e] = E, Q[g] = re, _e = g;
          else break e;
        }
      }
      return le;
    }
    function c(Q, le) {
      var re = Q.sortIndex - le.sortIndex;
      return re !== 0 ? re : Q.id - le.id;
    }
    if (i.unstable_now = void 0, typeof performance == "object" && typeof performance.now == "function") {
      var f = performance;
      i.unstable_now = function() {
        return f.now();
      };
    } else {
      var d = Date, m = d.now();
      i.unstable_now = function() {
        return d.now() - m;
      };
    }
    var v = [], w = [], b = 1, y = null, x = 3, O = !1, D = !1, j = !1, G = !1, X = typeof setTimeout == "function" ? setTimeout : null, P = typeof clearTimeout == "function" ? clearTimeout : null, de = typeof setImmediate < "u" ? setImmediate : null;
    function ue(Q) {
      for (var le = l(w); le !== null; ) {
        if (le.callback === null) s(w);
        else if (le.startTime <= Q)
          s(w), le.sortIndex = le.expirationTime, n(v, le);
        else break;
        le = l(w);
      }
    }
    function Ee(Q) {
      if (j = !1, ue(Q), !D)
        if (l(v) !== null)
          D = !0, Me || (Me = !0, Je());
        else {
          var le = l(w);
          le !== null && Ge(Ee, le.startTime - Q);
        }
    }
    var Me = !1, se = -1, pe = 5, tt = -1;
    function ot() {
      return G ? !0 : !(i.unstable_now() - tt < pe);
    }
    function nt() {
      if (G = !1, Me) {
        var Q = i.unstable_now();
        tt = Q;
        var le = !0;
        try {
          e: {
            D = !1, j && (j = !1, P(se), se = -1), O = !0;
            var re = x;
            try {
              t: {
                for (ue(Q), y = l(v); y !== null && !(y.expirationTime > Q && ot()); ) {
                  var _e = y.callback;
                  if (typeof _e == "function") {
                    y.callback = null, x = y.priorityLevel;
                    var ye = _e(
                      y.expirationTime <= Q
                    );
                    if (Q = i.unstable_now(), typeof ye == "function") {
                      y.callback = ye, ue(Q), le = !0;
                      break t;
                    }
                    y === l(v) && s(v), ue(Q);
                  } else s(v);
                  y = l(v);
                }
                if (y !== null) le = !0;
                else {
                  var yt = l(w);
                  yt !== null && Ge(
                    Ee,
                    yt.startTime - Q
                  ), le = !1;
                }
              }
              break e;
            } finally {
              y = null, x = re, O = !1;
            }
            le = void 0;
          }
        } finally {
          le ? Je() : Me = !1;
        }
      }
    }
    var Je;
    if (typeof de == "function")
      Je = function() {
        de(nt);
      };
    else if (typeof MessageChannel < "u") {
      var it = new MessageChannel(), Vt = it.port2;
      it.port1.onmessage = nt, Je = function() {
        Vt.postMessage(null);
      };
    } else
      Je = function() {
        X(nt, 0);
      };
    function Ge(Q, le) {
      se = X(function() {
        Q(i.unstable_now());
      }, le);
    }
    i.unstable_IdlePriority = 5, i.unstable_ImmediatePriority = 1, i.unstable_LowPriority = 4, i.unstable_NormalPriority = 3, i.unstable_Profiling = null, i.unstable_UserBlockingPriority = 2, i.unstable_cancelCallback = function(Q) {
      Q.callback = null;
    }, i.unstable_forceFrameRate = function(Q) {
      0 > Q || 125 < Q ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : pe = 0 < Q ? Math.floor(1e3 / Q) : 5;
    }, i.unstable_getCurrentPriorityLevel = function() {
      return x;
    }, i.unstable_next = function(Q) {
      switch (x) {
        case 1:
        case 2:
        case 3:
          var le = 3;
          break;
        default:
          le = x;
      }
      var re = x;
      x = le;
      try {
        return Q();
      } finally {
        x = re;
      }
    }, i.unstable_requestPaint = function() {
      G = !0;
    }, i.unstable_runWithPriority = function(Q, le) {
      switch (Q) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          Q = 3;
      }
      var re = x;
      x = Q;
      try {
        return le();
      } finally {
        x = re;
      }
    }, i.unstable_scheduleCallback = function(Q, le, re) {
      var _e = i.unstable_now();
      switch (typeof re == "object" && re !== null ? (re = re.delay, re = typeof re == "number" && 0 < re ? _e + re : _e) : re = _e, Q) {
        case 1:
          var ye = -1;
          break;
        case 2:
          ye = 250;
          break;
        case 5:
          ye = 1073741823;
          break;
        case 4:
          ye = 1e4;
          break;
        default:
          ye = 5e3;
      }
      return ye = re + ye, Q = {
        id: b++,
        callback: le,
        priorityLevel: Q,
        startTime: re,
        expirationTime: ye,
        sortIndex: -1
      }, re > _e ? (Q.sortIndex = re, n(w, Q), l(v) === null && Q === l(w) && (j ? (P(se), se = -1) : j = !0, Ge(Ee, re - _e))) : (Q.sortIndex = ye, n(v, Q), D || O || (D = !0, Me || (Me = !0, Je()))), Q;
    }, i.unstable_shouldYield = ot, i.unstable_wrapCallback = function(Q) {
      var le = x;
      return function() {
        var re = x;
        x = le;
        try {
          return Q.apply(this, arguments);
        } finally {
          x = re;
        }
      };
    };
  })(Vd)), Vd;
}
var Xv;
function e_() {
  return Xv || (Xv = 1, Gd.exports = W2()), Gd.exports;
}
var Bd = { exports: {} }, zt = {};
/**
 * @license React
 * react-dom.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Iv;
function t_() {
  if (Iv) return zt;
  Iv = 1;
  var i = Fh();
  function n(b) {
    var y = "https://react.dev/errors/" + b;
    if (1 < arguments.length) {
      y += "?args[]=" + encodeURIComponent(arguments[1]);
      for (var x = 2; x < arguments.length; x++)
        y += "&args[]=" + encodeURIComponent(arguments[x]);
    }
    return "Minified React error #" + b + "; visit " + y + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
  }
  function l() {
  }
  var s = {
    d: {
      f: l,
      r: function() {
        throw Error(n(522));
      },
      D: l,
      C: l,
      L: l,
      m: l,
      X: l,
      S: l,
      M: l
    },
    p: 0,
    findDOMNode: null
  }, c = Symbol.for("react.portal"), f = Symbol.for("react.recoverable"), d = Symbol.for("react.optimistic_key");
  function m(b, y, x) {
    var O = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
    return {
      $$typeof: c,
      key: O == null ? null : O === d ? d : "" + O,
      children: b,
      containerInfo: y,
      implementation: x
    };
  }
  var v = i.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  function w(b, y) {
    if (b === "font") return "";
    if (typeof y == "string")
      return y === "use-credentials" ? y : "";
  }
  return zt.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = s, zt.browser = function(b) {
    return { $$typeof: f, _reason: b };
  }, zt.createPortal = function(b, y) {
    var x = 2 < arguments.length && arguments[2] !== void 0 ? arguments[2] : null;
    if (!y || y.nodeType !== 1 && y.nodeType !== 9 && y.nodeType !== 11)
      throw Error(n(299));
    return m(b, y, null, x);
  }, zt.flushSync = function(b) {
    var y = v.T, x = s.p;
    try {
      if (v.T = null, s.p = 2, b) return b();
    } finally {
      v.T = y, s.p = x, s.d.f();
    }
  }, zt.preconnect = function(b, y) {
    typeof b == "string" && (y ? (y = y.crossOrigin, y = typeof y == "string" ? y === "use-credentials" ? y : "" : void 0) : y = null, s.d.C(b, y));
  }, zt.prefetchDNS = function(b) {
    typeof b == "string" && s.d.D(b);
  }, zt.preinit = function(b, y) {
    if (typeof b == "string" && y && typeof y.as == "string") {
      var x = y.as, O = w(x, y.crossOrigin), D = typeof y.integrity == "string" ? y.integrity : void 0, j = typeof y.fetchPriority == "string" ? y.fetchPriority : void 0;
      x === "style" ? s.d.S(
        b,
        typeof y.precedence == "string" ? y.precedence : void 0,
        {
          crossOrigin: O,
          integrity: D,
          fetchPriority: j
        }
      ) : x === "script" && s.d.X(b, {
        crossOrigin: O,
        integrity: D,
        fetchPriority: j,
        nonce: typeof y.nonce == "string" ? y.nonce : void 0
      });
    }
  }, zt.preinitModule = function(b, y) {
    if (typeof b == "string")
      if (typeof y == "object" && y !== null) {
        if (y.as == null || y.as === "script") {
          var x = w(
            y.as,
            y.crossOrigin
          );
          s.d.M(b, {
            crossOrigin: x,
            integrity: typeof y.integrity == "string" ? y.integrity : void 0,
            nonce: typeof y.nonce == "string" ? y.nonce : void 0,
            fetchPriority: typeof y.fetchPriority == "string" ? y.fetchPriority : void 0
          });
        }
      } else y == null && s.d.M(b);
  }, zt.preload = function(b, y) {
    if (typeof b == "string" && typeof y == "object" && y !== null && typeof y.as == "string") {
      var x = y.as, O = w(x, y.crossOrigin);
      s.d.L(b, x, {
        crossOrigin: O,
        integrity: typeof y.integrity == "string" ? y.integrity : void 0,
        nonce: typeof y.nonce == "string" ? y.nonce : void 0,
        type: typeof y.type == "string" ? y.type : void 0,
        fetchPriority: typeof y.fetchPriority == "string" ? y.fetchPriority : void 0,
        referrerPolicy: typeof y.referrerPolicy == "string" ? y.referrerPolicy : void 0,
        imageSrcSet: typeof y.imageSrcSet == "string" ? y.imageSrcSet : void 0,
        imageSizes: typeof y.imageSizes == "string" ? y.imageSizes : void 0,
        media: typeof y.media == "string" ? y.media : void 0
      });
    }
  }, zt.preloadModule = function(b, y) {
    if (typeof b == "string")
      if (y) {
        var x = w(y.as, y.crossOrigin);
        s.d.m(b, {
          as: typeof y.as == "string" && y.as !== "script" ? y.as : void 0,
          crossOrigin: x,
          integrity: typeof y.integrity == "string" ? y.integrity : void 0,
          nonce: typeof y.nonce == "string" ? y.nonce : void 0,
          fetchPriority: typeof y.fetchPriority == "string" ? y.fetchPriority : void 0
        });
      } else s.d.m(b);
  }, zt.requestFormReset = function(b) {
    s.d.r(b);
  }, zt.unstable_batchedUpdates = function(b, y) {
    return b(y);
  }, zt.useFormState = function(b, y, x) {
    return v.H.useFormState(b, y, x);
  }, zt.useFormStatus = function() {
    return v.H.useHostTransitionStatus();
  }, zt.version = "19.3.1", zt;
}
var Kv;
function n_() {
  if (Kv) return Bd.exports;
  Kv = 1;
  function i() {
    if (!(typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u" || typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE != "function"))
      try {
        __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(i);
      } catch (n) {
        console.error(n);
      }
  }
  return i(), Bd.exports = t_(), Bd.exports;
}
/**
 * @license React
 * react-dom-client.production.js
 *
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Qv;
function i_() {
  if (Qv) return as;
  Qv = 1;
  var i = e_(), n = Fh(), l = n_();
  function s(e) {
    var t = "https://react.dev/errors/" + e;
    if (1 < arguments.length) {
      t += "?args[]=" + encodeURIComponent(arguments[1]);
      for (var a = 2; a < arguments.length; a++)
        t += "&args[]=" + encodeURIComponent(arguments[a]);
    }
    return "Minified React error #" + e + "; visit " + t + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
  }
  function c(e) {
    return !(!e || e.nodeType !== 1 && e.nodeType !== 9 && e.nodeType !== 11);
  }
  function f(e) {
    for (var t = e, a = t; a && !a.alternate; )
      t = a, (t.flags & 4098) !== 0 && (e = t.return), a = t.return;
    for (; t.return; ) t = t.return;
    return t.tag === 3 ? e : null;
  }
  function d(e) {
    if (e.tag === 13) {
      var t = e.memoizedState;
      if (t === null && (e = e.alternate, e !== null && (t = e.memoizedState)), t !== null) return t.dehydrated;
    }
    return null;
  }
  function m(e) {
    if (e.tag === 31) {
      var t = e.memoizedState;
      if (t === null && (e = e.alternate, e !== null && (t = e.memoizedState)), t !== null) return t.dehydrated;
    }
    return null;
  }
  function v(e) {
    if (f(e) !== e)
      throw Error(s(188));
  }
  function w(e) {
    var t = e.alternate;
    if (!t) {
      if (t = f(e), t === null) throw Error(s(188));
      return t !== e ? null : e;
    }
    for (var a = e, r = t; ; ) {
      var u = a.return;
      if (u === null) break;
      var o = u.alternate;
      if (o === null) {
        if (r = u.return, r !== null) {
          a = r;
          continue;
        }
        break;
      }
      if (u.child === o.child) {
        for (o = u.child; o; ) {
          if (o === a) return v(u), e;
          if (o === r) return v(u), t;
          o = o.sibling;
        }
        throw Error(s(188));
      }
      if (a.return !== r.return) a = u, r = o;
      else {
        for (var h = !1, p = u.child; p; ) {
          if (p === a) {
            h = !0, a = u, r = o;
            break;
          }
          if (p === r) {
            h = !0, r = u, a = o;
            break;
          }
          p = p.sibling;
        }
        if (!h) {
          for (p = o.child; p; ) {
            if (p === a) {
              h = !0, a = o, r = u;
              break;
            }
            if (p === r) {
              h = !0, r = o, a = u;
              break;
            }
            p = p.sibling;
          }
          if (!h) throw Error(s(189));
        }
      }
      if (a.alternate !== r) throw Error(s(190));
    }
    if (a.tag !== 3) throw Error(s(188));
    return a.stateNode.current === a ? e : t;
  }
  function b(e) {
    var t = e.tag;
    if (t === 5 || t === 26 || t === 27 || t === 6) return e;
    for (e = e.child; e !== null; ) {
      if (t = b(e), t !== null) return t;
      e = e.sibling;
    }
    return null;
  }
  function y(e, t, a, r, u, o) {
    for (; e !== null; ) {
      if ((e.tag === 5 || e.tag === 27 || e.tag === 6) && a(e, r, u, o) || (e.tag !== 22 || e.memoizedState === null) && (t || e.tag !== 5 && e.tag !== 27) && y(
        e.child,
        t,
        a,
        r,
        u,
        o
      ))
        return !0;
      e = e.sibling;
    }
    return !1;
  }
  function x(e) {
    for (e = e.return; e !== null; ) {
      if (e.tag === 3 || e.tag === 5 || e.tag === 27) return e;
      e = e.return;
    }
    return null;
  }
  function O(e) {
    var t = !1;
    for (e = e.return; e !== null && (e.tag === 4 && (t = !0), !(e.tag === 3 || e.tag === 5 || e.tag === 27)); )
      e = e.return;
    return t;
  }
  function D(e) {
    var t = [null, null], a = x(e);
    return a === null || j(
      t,
      e,
      a.child,
      { foundSelf: !1 }
    ), t;
  }
  function j(e, t, a, r) {
    for (; a !== null; ) {
      if (a === t) r.foundSelf = !0;
      else if (a.tag === 5 || a.tag === 27 || a.tag === 6) {
        if (r.foundSelf) return e[1] = a, !0;
        e[0] = a;
      } else if ((a.tag !== 22 || a.memoizedState === null) && j(
        e,
        t,
        a.child,
        r
      ))
        return !0;
      a = a.sibling;
    }
    return !1;
  }
  function G(e) {
    switch (e.tag) {
      case 5:
      case 27:
      case 6:
        return e.stateNode;
      case 3:
        return e.stateNode.containerInfo;
      default:
        throw Error(s(559));
    }
  }
  var X = null, P = null;
  function de(e, t, a) {
    return e === a ? !0 : e === t ? (X = e, !0) : !1;
  }
  function ue(e, t, a) {
    return e === a ? (P = e, !1) : e === t ? (P !== null && (X = e), !0) : !1;
  }
  function Ee(e) {
    if (e === null) return null;
    do
      e = e === null ? null : e.return;
    while (e && e.tag !== 5 && e.tag !== 27 && e.tag !== 3);
    return e || null;
  }
  function Me(e, t, a) {
    for (var r = 0, u = e; u; u = a(u)) r++;
    u = 0;
    for (var o = t; o; o = a(o)) u++;
    for (; 0 < r - u; ) e = a(e), r--;
    for (; 0 < u - r; ) t = a(t), u--;
    for (; r--; ) {
      if (e === t || t !== null && e === t.alternate)
        return e;
      e = a(e), t = a(t);
    }
    return null;
  }
  var se = Object.assign, pe = Symbol.for("react.element"), tt = Symbol.for("react.transitional.element"), ot = Symbol.for("react.portal"), nt = Symbol.for("react.fragment"), Je = Symbol.for("react.strict_mode"), it = Symbol.for("react.profiler"), Vt = Symbol.for("react.consumer"), Ge = Symbol.for("react.context"), Q = Symbol.for("react.forward_ref"), le = Symbol.for("react.suspense"), re = Symbol.for("react.suspense_list"), _e = Symbol.for("react.memo"), ye = Symbol.for("react.lazy"), yt = Symbol.for("react.activity"), vt = Symbol.for("react.legacy_hidden"), Ot = Symbol.for("react.memo_cache_sentinel"), g = Symbol.for("react.view_transition"), E = Symbol.for("react.recoverable"), U = Symbol.iterator;
  function k(e) {
    return e === null || typeof e != "object" ? null : (e = U && e[U] || e["@@iterator"], typeof e == "function" ? e : null);
  }
  var V = Symbol.for("react.client.reference");
  function F(e) {
    if (e == null) return null;
    if (typeof e == "function")
      return e.$$typeof === V ? null : e.displayName || e.name || null;
    if (typeof e == "string") return e;
    switch (e) {
      case nt:
        return "Fragment";
      case it:
        return "Profiler";
      case Je:
        return "StrictMode";
      case le:
        return "Suspense";
      case re:
        return "SuspenseList";
      case yt:
        return "Activity";
      case g:
        return "ViewTransition";
    }
    if (typeof e == "object")
      switch (e.$$typeof) {
        case ot:
          return "Portal";
        case Ge:
          return e.displayName || "Context";
        case Vt:
          return (e._context.displayName || "Context") + ".Consumer";
        case Q:
          var t = e.render;
          return e = e.displayName, e || (e = t.displayName || t.name || "", e = e !== "" ? "ForwardRef(" + e + ")" : "ForwardRef"), e;
        case _e:
          return t = e.displayName || null, t !== null ? t : F(e.type) || "Memo";
        case ye:
          t = e._payload, e = e._init;
          try {
            return F(e(t));
          } catch {
          }
      }
    return null;
  }
  var Z = Array.isArray, B = n.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, ee = l.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, $e = {
    pending: !1,
    data: null,
    method: null,
    action: null
  }, Bt = [], Zt = -1;
  function bt(e) {
    return { current: e };
  }
  function Ye(e) {
    0 > Zt || (e.current = Bt[Zt], Bt[Zt] = null, Zt--);
  }
  function Oe(e, t) {
    Zt++, Bt[Zt] = e.current, e.current = t;
  }
  var Pt = bt(null), Nn = bt(null), Be = bt(null), Ei = bt(null);
  function Rt(e, t) {
    switch (Oe(Be, t), Oe(Nn, e), Oe(Pt, null), t.nodeType) {
      case 9:
      case 11:
        e = (e = t.documentElement) && (e = e.namespaceURI) ? Qy(e) : 0;
        break;
      default:
        if (e = t.tagName, t = t.namespaceURI)
          t = Qy(t), e = Zy(t, e);
        else
          switch (e) {
            case "svg":
              e = 1;
              break;
            case "math":
              e = 2;
              break;
            default:
              e = 0;
          }
    }
    Ye(Pt), Oe(Pt, e);
  }
  function er() {
    Ye(Pt), Ye(Nn), Ye(Be);
  }
  function Jo(e) {
    var t = e.memoizedState;
    t !== null && (qr._currentValue = t.memoizedState, Oe(Ei, e)), t = Pt.current;
    var a = Zy(t, e.type);
    t !== a && (Oe(Nn, e), Oe(Pt, a));
  }
  function Gs(e) {
    Nn.current === e && (Ye(Pt), Ye(Nn)), Ei.current === e && (Ye(Ei), qr._currentValue = $e);
  }
  var Wo, gm;
  function Ti(e) {
    if (Wo === void 0)
      try {
        throw Error();
      } catch (a) {
        var t = a.stack.trim().match(/\n( *(at )?)/);
        Wo = t && t[1] || "", gm = -1 < a.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < a.stack.indexOf("@") ? "@unknown:0:0" : "";
      }
    return `
` + Wo + e + gm;
  }
  var ec = !1;
  function tc(e, t) {
    if (!e || ec) return "";
    ec = !0;
    var a = Error.prepareStackTrace;
    Error.prepareStackTrace = void 0;
    try {
      var r = {
        DetermineComponentFrameRoot: function() {
          try {
            if (t) {
              var L = function() {
                throw Error();
              };
              if (Object.defineProperty(L.prototype, "props", {
                set: function() {
                  throw Error();
                }
              }), typeof Reflect == "object" && Reflect.construct) {
                try {
                  Reflect.construct(L, []);
                } catch (K) {
                  var z = K;
                }
                Reflect.construct(e, [], L);
              } else {
                try {
                  L.call();
                } catch (K) {
                  z = K;
                }
                L = !1;
                try {
                  var R = Object.getOwnPropertyDescriptor(
                    e.prototype,
                    "props"
                  );
                  Object.defineProperty(e.prototype, "props", {
                    configurable: !0,
                    set: function() {
                      throw Error();
                    }
                  }), L = !0, new e();
                } finally {
                  L && (R !== void 0 ? Object.defineProperty(e.prototype, "props", R) : delete e.prototype.props);
                }
              }
            } else {
              try {
                throw Error();
              } catch (K) {
                z = K;
              }
              (L = e()) && typeof L.catch == "function" && L.catch(function() {
              });
            }
          } catch (K) {
            if (K && z && typeof K.stack == "string")
              return [K.stack, z.stack];
          }
          return [null, null];
        }
      };
      r.DetermineComponentFrameRoot.displayName = "DetermineComponentFrameRoot";
      var u = Object.getOwnPropertyDescriptor(
        r.DetermineComponentFrameRoot,
        "name"
      );
      u && u.configurable && Object.defineProperty(
        r.DetermineComponentFrameRoot,
        "name",
        { value: "DetermineComponentFrameRoot" }
      );
      var o = r.DetermineComponentFrameRoot(), h = o[0], p = o[1];
      if (h && p) {
        var S = h.split(`
`), M = p.split(`
`);
        for (u = r = 0; r < S.length && !S[r].includes("DetermineComponentFrameRoot"); )
          r++;
        for (; u < M.length && !M[u].includes(
          "DetermineComponentFrameRoot"
        ); )
          u++;
        if (r === S.length || u === M.length)
          for (r = S.length - 1, u = M.length - 1; 1 <= r && 0 <= u && S[r] !== M[u]; )
            u--;
        for (; 1 <= r && 0 <= u; r--, u--)
          if (S[r] !== M[u]) {
            if (r !== 1 || u !== 1)
              do
                if (r--, u--, 0 > u || S[r] !== M[u]) {
                  var C = `
` + S[r].replace(" at new ", " at ");
                  return e.displayName && C.includes("<anonymous>") && (C = C.replace("<anonymous>", e.displayName)), C;
                }
              while (1 <= r && 0 <= u);
            break;
          }
      }
    } finally {
      ec = !1, Error.prepareStackTrace = a;
    }
    return (a = e ? e.displayName || e.name : "") ? Ti(a) : "";
  }
  function Jw(e, t) {
    switch (e.tag) {
      case 26:
      case 27:
      case 5:
        return Ti(e.type);
      case 16:
        return Ti("Lazy");
      case 13:
        return e.child !== t && t !== null ? Ti("Suspense Fallback") : Ti("Suspense");
      case 19:
        return Ti("SuspenseList");
      case 0:
      case 15:
        return tc(e.type, !1);
      case 11:
        return tc(e.type.render, !1);
      case 1:
        return tc(e.type, !0);
      case 31:
        return Ti("Activity");
      case 30:
        return Ti("ViewTransition");
      default:
        return "";
    }
  }
  function ym(e) {
    try {
      var t = "", a = null;
      do
        t += Jw(e, a), a = e, e = e.return;
      while (e);
      return t;
    } catch (r) {
      return `
Error generating stack: ` + r.message + `
` + r.stack;
    }
  }
  var nc = Object.prototype.hasOwnProperty, ic = i.unstable_scheduleCallback, ac = i.unstable_cancelCallback, Ww = i.unstable_shouldYield, eS = i.unstable_requestPaint, Jt = i.unstable_now, tS = i.unstable_getCurrentPriorityLevel, vm = i.unstable_ImmediatePriority, bm = i.unstable_UserBlockingPriority, Vs = i.unstable_NormalPriority, nS = i.unstable_LowPriority, wm = i.unstable_IdlePriority, iS = i.log, aS = i.unstable_setDisableYieldValue, cl = null, Wt = null;
  function zi(e) {
    if (typeof iS == "function" && aS(e), Wt && typeof Wt.setStrictMode == "function")
      try {
        Wt.setStrictMode(cl, e);
      } catch {
      }
  }
  var en = Math.clz32 ? Math.clz32 : sS, rS = Math.log, lS = Math.LN2;
  function sS(e) {
    return e >>>= 0, e === 0 ? 32 : 31 - (rS(e) / lS | 0) | 0;
  }
  var Bs = 256, qs = 262144, Hs = 4194304;
  function ya(e) {
    var t = e & 42;
    if (t !== 0) return t;
    switch (e & -e) {
      case 1:
        return 1;
      case 2:
        return 2;
      case 4:
        return 4;
      case 8:
        return 8;
      case 16:
        return 16;
      case 32:
        return 32;
      case 64:
        return 64;
      case 128:
        return 128;
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
        return e & -e;
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
        return e & 3932160;
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        return e & 62914560;
      case 67108864:
        return 67108864;
      case 134217728:
        return 134217728;
      case 268435456:
        return 268435456;
      case 536870912:
        return 536870912;
      case 1073741824:
        return 0;
      default:
        return e;
    }
  }
  function js(e, t, a) {
    var r = e.pendingLanes;
    if (r === 0) return 0;
    var u = 0, o = e.suspendedLanes, h = e.pingedLanes;
    e = e.warmLanes;
    var p = r & 134217727;
    return p !== 0 ? (r = p & ~o, r !== 0 ? u = ya(r) : (h &= p, h !== 0 ? u = ya(h) : a || (a = p & ~e, a !== 0 && (u = ya(a))))) : (p = r & ~o, p !== 0 ? u = ya(p) : h !== 0 ? u = ya(h) : a || (a = r & ~e, a !== 0 && (u = ya(a)))), u === 0 ? 0 : t !== 0 && t !== u && (t & o) === 0 && (o = u & -u, a = t & -t, o >= a || o === 32 && (a & 4194048) !== 0) ? t : u;
  }
  function fl(e, t) {
    return (e.pendingLanes & ~(e.suspendedLanes & ~e.pingedLanes) & t) === 0;
  }
  function Sm(e, t) {
    (t & 8) !== 0 && (t |= t & 32);
    var a = e.entangledLanes;
    if (a !== 0)
      for (e = e.entanglements, a &= t; 0 < a; ) {
        var r = 31 - en(a), u = 1 << r;
        t |= e[r], a &= ~u;
      }
    return t;
  }
  function uS(e, t) {
    switch (e) {
      case 1:
      case 2:
      case 4:
      case 8:
      case 64:
        return t + 250;
      case 16:
      case 32:
      case 128:
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
        return t + 5e3;
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        return -1;
      case 67108864:
      case 134217728:
      case 268435456:
      case 536870912:
      case 1073741824:
        return -1;
      default:
        return -1;
    }
  }
  function _m() {
    var e = Hs;
    return Hs <<= 1, (Hs & 62914560) === 0 && (Hs = 4194304), e;
  }
  function rc(e) {
    for (var t = [], a = 0; 31 > a; a++) t.push(e);
    return t;
  }
  function dl(e, t) {
    e.pendingLanes |= t, t !== 268435456 && (e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0);
  }
  function oS(e, t, a, r, u, o) {
    var h = e.pendingLanes;
    e.pendingLanes = a, e.suspendedLanes = 0, e.pingedLanes = 0, e.warmLanes = 0, e.expiredLanes &= a, e.entangledLanes &= a, e.errorRecoveryDisabledLanes &= a, e.shellSuspendCounter = 0;
    var p = e.entanglements, S = e.expirationTimes, M = e.hiddenUpdates;
    for (a = h & ~a; 0 < a; ) {
      var C = 31 - en(a), L = 1 << C;
      p[C] = 0, S[C] = -1;
      var z = M[C];
      if (z !== null)
        for (M[C] = null, C = 0; C < z.length; C++) {
          var R = z[C];
          R !== null && (R.lane &= -536870913);
        }
      a &= ~L;
    }
    r !== 0 && xm(e, r, 0), o !== 0 && u === 0 && e.tag !== 0 && (e.suspendedLanes |= o & ~(h & ~t));
  }
  function xm(e, t, a) {
    e.pendingLanes |= t, e.suspendedLanes &= ~t;
    var r = 31 - en(t);
    e.entangledLanes |= t, e.entanglements[r] = e.entanglements[r] | 1073741824 | a & 261930;
  }
  function Em(e, t) {
    var a = e.entangledLanes |= t;
    for (e = e.entanglements; a; ) {
      var r = 31 - en(a), u = 1 << r;
      u & t | e[r] & t && (e[r] |= t), a &= ~u;
    }
  }
  function Tm(e, t) {
    var a = t & -t;
    return a = (a & 42) !== 0 ? 1 : lc(a), (a & (e.suspendedLanes | t)) !== 0 ? 0 : a;
  }
  function lc(e) {
    switch (e) {
      case 2:
        e = 1;
        break;
      case 8:
        e = 4;
        break;
      case 32:
        e = 16;
        break;
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        e = 128;
        break;
      case 268435456:
        e = 134217728;
        break;
      default:
        e = 0;
    }
    return e;
  }
  function sc(e) {
    return e &= -e, 2 < e ? 8 < e ? (e & 134217727) !== 0 ? 32 : 268435456 : 8 : 2;
  }
  function zm() {
    var e = ee.p;
    return e !== 0 ? e : (e = window.event, e === void 0 ? 32 : Dv(e.type));
  }
  function Am(e, t) {
    var a = ee.p;
    try {
      return ee.p = e, t();
    } finally {
      ee.p = a;
    }
  }
  var ri = Math.random().toString(36).slice(2), wt = "__reactFiber$" + ri, qt = "__reactProps$" + ri, tr = "__reactContainer$" + ri, Mm = "__reactEvents$" + ri, cS = "__reactListeners$" + ri, fS = "__reactHandles$" + ri, Nm = "__reactResources$" + ri, hl = "__reactMarker$" + ri, Ys = "__reactLoad$" + ri;
  function Fs(e) {
    delete e[wt], delete e[qt], delete e[cS], delete e[fS];
  }
  function va(e) {
    var t;
    if (t = e[wt]) return t;
    for (var a = e.parentNode; a; ) {
      if (t = a[tr] || a[wt]) {
        if (a = t.alternate, t.child !== null || a !== null && a.child !== null)
          for (e = hv(e); e !== null; ) {
            if (a = e[wt]) return a;
            e = hv(e);
          }
        return t;
      }
      e = a, a = e.parentNode;
    }
    return null;
  }
  function nr(e) {
    if (e = e[wt] || e[tr]) {
      var t = e.tag;
      if (t === 5 || t === 6 || t === 13 || t === 31 || t === 26 || t === 27 || t === 3)
        return e;
    }
    return null;
  }
  function ml(e) {
    var t = e.tag;
    if (t === 5 || t === 26 || t === 27 || t === 6) return e.stateNode;
    throw Error(s(33));
  }
  function ir(e) {
    var t = e[Nm];
    return t || (t = e[Nm] = { hoistableStyles: /* @__PURE__ */ new Map(), hoistableScripts: /* @__PURE__ */ new Map() }), t;
  }
  function ft(e) {
    e[hl] = !0;
  }
  function Om(e) {
    e[Ys] = void 0;
  }
  var Rm = /* @__PURE__ */ new Set(), Cm = {};
  function ba(e, t) {
    ar(e, t), ar(e + "Capture", t);
  }
  function ar(e, t) {
    for (Cm[e] = t, e = 0; e < t.length; e++)
      Rm.add(t[e]);
  }
  var dS = RegExp(
    "^[:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD][:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$"
  ), Dm = {}, Um = {};
  function hS(e) {
    return nc.call(Um, e) ? !0 : nc.call(Dm, e) ? !1 : dS.test(e) ? Um[e] = !0 : (Dm[e] = !0, !1);
  }
  var ze = !1;
  function $m() {
    var e = ze;
    return ze = !1, e;
  }
  function Xs(e, t, a) {
    if (hS(t))
      if (a === null) e.removeAttribute(t);
      else {
        switch (typeof a) {
          case "undefined":
          case "function":
          case "symbol":
            e.removeAttribute(t);
            return;
          case "boolean":
            var r = t.toLowerCase().slice(0, 5);
            if (r !== "data-" && r !== "aria-") {
              e.removeAttribute(t);
              return;
            }
        }
        e.setAttribute(t, a);
      }
  }
  function Is(e, t, a) {
    if (a === null) e.removeAttribute(t);
    else {
      switch (typeof a) {
        case "undefined":
        case "function":
        case "symbol":
        case "boolean":
          e.removeAttribute(t);
          return;
      }
      e.setAttribute(t, a);
    }
  }
  function li(e, t, a, r) {
    if (r === null) e.removeAttribute(a);
    else {
      switch (typeof r) {
        case "undefined":
        case "function":
        case "symbol":
        case "boolean":
          e.removeAttribute(a);
          return;
      }
      e.setAttributeNS(t, a, r);
    }
  }
  function tn(e) {
    switch (typeof e) {
      case "bigint":
      case "boolean":
      case "number":
      case "string":
      case "undefined":
        return e;
      case "object":
        return e;
      default:
        return "";
    }
  }
  function Lm(e) {
    var t = e.type;
    return (e = e.nodeName) && e.toLowerCase() === "input" && (t === "checkbox" || t === "radio");
  }
  function mS(e, t, a) {
    var r = Object.getOwnPropertyDescriptor(
      e.constructor.prototype,
      t
    );
    if (!e.hasOwnProperty(t) && typeof r < "u" && typeof r.get == "function" && typeof r.set == "function") {
      var u = r.get, o = r.set;
      return Object.defineProperty(e, t, {
        configurable: !0,
        get: function() {
          return u.call(this);
        },
        set: function(h) {
          a = "" + h, o.call(this, h);
        }
      }), Object.defineProperty(e, t, {
        enumerable: r.enumerable
      }), {
        getValue: function() {
          return a;
        },
        setValue: function(h) {
          a = "" + h;
        },
        stopTracking: function() {
          e._valueTracker = null, delete e[t];
        }
      };
    }
  }
  function uc(e) {
    if (!e._valueTracker) {
      var t = Lm(e) ? "checked" : "value";
      e._valueTracker = mS(
        e,
        t,
        "" + e[t]
      );
    }
  }
  function km(e) {
    if (!e) return !1;
    var t = e._valueTracker;
    if (!t) return !0;
    var a = t.getValue(), r = "";
    return e && (r = Lm(e) ? e.checked ? "true" : "false" : e.value), e = r, e !== a ? (t.setValue(e), !0) : !1;
  }
  var pS = /[\n"\\]/g;
  function hn(e) {
    return e.replace(
      pS,
      function(t) {
        return "\\" + t.charCodeAt(0).toString(16) + " ";
      }
    );
  }
  function oc(e, t, a, r, u, o, h, p) {
    e.name = "", h != null && typeof h != "function" && typeof h != "symbol" && typeof h != "boolean" ? e.type = h : e.removeAttribute("type"), t != null ? h === "number" ? (t === 0 && e.value === "" || e.value != t) && (e.value = "" + tn(t)) : e.value !== "" + tn(t) && (e.value = "" + tn(t)) : h !== "submit" && h !== "reset" || e.removeAttribute("value"), t != null ? h === "number" && e.value == t ? cc(e, tn(e.value)) : cc(e, tn(t)) : a != null ? cc(e, tn(a)) : r != null && e.removeAttribute("value"), u == null && o != null && (e.defaultChecked = !!o), u != null && (e.checked = u && typeof u != "function" && typeof u != "symbol"), p != null && typeof p != "function" && typeof p != "symbol" && typeof p != "boolean" ? e.name = "" + tn(p) : e.removeAttribute("name");
  }
  function Gm(e, t, a, r, u, o, h, p) {
    if (o != null && typeof o != "function" && typeof o != "symbol" && typeof o != "boolean" && (e.type = o), t != null || a != null) {
      if (!(o !== "submit" && o !== "reset" || t != null)) {
        uc(e);
        return;
      }
      a = a != null ? "" + tn(a) : "", t = t != null ? "" + tn(t) : a, p || t === e.value || (e.value = t), e.defaultValue = t;
    }
    r = r ?? u, r = typeof r != "function" && typeof r != "symbol" && !!r, e.checked = p ? e.checked : !!r, e.defaultChecked = !!r, h != null && typeof h != "function" && typeof h != "symbol" && typeof h != "boolean" && (e.name = h), uc(e);
  }
  function cc(e, t) {
    e.defaultValue !== "" + t && (e.defaultValue = "" + t);
  }
  function rr(e, t, a, r) {
    if (e = e.options, t) {
      t = {};
      for (var u = 0; u < a.length; u++)
        t["$" + a[u]] = !0;
      for (a = 0; a < e.length; a++)
        u = t.hasOwnProperty("$" + e[a].value), e[a].selected !== u && (e[a].selected = u), u && r && (e[a].defaultSelected = !0);
    } else {
      for (a = "" + tn(a), t = null, u = 0; u < e.length; u++) {
        if (e[u].value === a) {
          e[u].selected = !0, r && (e[u].defaultSelected = !0);
          return;
        }
        t !== null || e[u].disabled || (t = e[u]);
      }
      t !== null && (t.selected = !0);
    }
  }
  function Vm(e, t, a) {
    if (t != null && (t = "" + tn(t), t !== e.value && (e.value = t), a == null)) {
      e.defaultValue !== t && (e.defaultValue = t);
      return;
    }
    e.defaultValue = a != null ? "" + tn(a) : "";
  }
  function Bm(e, t, a, r) {
    if (t == null) {
      if (r != null) {
        if (a != null) throw Error(s(92));
        if (Z(r)) {
          if (1 < r.length) throw Error(s(93));
          r = r[0];
        }
        a = r;
      }
      a == null && (a = ""), t = a;
    }
    a = tn(t), e.defaultValue = a, r = e.textContent, r === a && r !== "" && r !== null && (e.value = r), uc(e);
  }
  function lr(e, t) {
    if (t) {
      var a = e.firstChild;
      if (a && a === e.lastChild && a.nodeType === 3) {
        a.nodeValue = t;
        return;
      }
    }
    e.textContent = t;
  }
  var gS = new Set(
    "animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow flexPositive flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart gridColumn gridColumnEnd gridColumnSpan gridColumnStart fontWeight lineClamp lineHeight opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity stopOpacity strokeDasharray strokeDashoffset strokeMiterlimit strokeOpacity strokeWidth MozAnimationIterationCount MozBoxFlex MozBoxFlexGroup MozLineClamp msAnimationIterationCount msFlex msZoom msFlexGrow msFlexNegative msFlexOrder msFlexPositive msFlexShrink msGridColumn msGridColumnSpan msGridRow msGridRowSpan WebkitAnimationIterationCount WebkitBoxFlex WebKitBoxFlexGroup WebkitBoxOrdinalGroup WebkitColumnCount WebkitColumns WebkitFlex WebkitFlexGrow WebkitFlexPositive WebkitFlexShrink WebkitLineClamp".split(
      " "
    )
  );
  function qm(e, t, a) {
    var r = t.indexOf("--") === 0;
    a == null || typeof a == "boolean" || a === "" ? r ? e.setProperty(t, "") : t === "float" ? e.cssFloat = "" : e[t] = "" : r ? e.setProperty(t, a) : typeof a != "number" || a === 0 || gS.has(t) ? t === "float" ? e.cssFloat = a : e[t] = ("" + a).trim() : e[t] = a + "px";
  }
  function Hm(e, t, a) {
    if (t != null && typeof t != "object")
      throw Error(s(62));
    if (e = e.style, a != null) {
      for (var r in a)
        !a.hasOwnProperty(r) || t != null && t.hasOwnProperty(r) || (r.indexOf("--") === 0 ? e.setProperty(r, "") : r === "float" ? e.cssFloat = "" : e[r] = "", ze = !0);
      for (var u in t)
        r = t[u], t.hasOwnProperty(u) && a[u] !== r && (qm(e, u, r), ze = !0);
    } else
      for (var o in t)
        t.hasOwnProperty(o) && qm(e, o, t[o]);
  }
  function fc(e) {
    if (e.indexOf("-") === -1) return !1;
    switch (e) {
      case "annotation-xml":
      case "color-profile":
      case "font-face":
      case "font-face-src":
      case "font-face-uri":
      case "font-face-format":
      case "font-face-name":
      case "missing-glyph":
        return !1;
      default:
        return !0;
    }
  }
  var yS = /* @__PURE__ */ new Map([
    ["acceptCharset", "accept-charset"],
    ["htmlFor", "for"],
    ["httpEquiv", "http-equiv"],
    ["crossOrigin", "crossorigin"],
    ["accentHeight", "accent-height"],
    ["alignmentBaseline", "alignment-baseline"],
    ["arabicForm", "arabic-form"],
    ["baselineShift", "baseline-shift"],
    ["capHeight", "cap-height"],
    ["clipPath", "clip-path"],
    ["clipRule", "clip-rule"],
    ["colorInterpolation", "color-interpolation"],
    ["colorInterpolationFilters", "color-interpolation-filters"],
    ["colorProfile", "color-profile"],
    ["colorRendering", "color-rendering"],
    ["dominantBaseline", "dominant-baseline"],
    ["enableBackground", "enable-background"],
    ["fillOpacity", "fill-opacity"],
    ["fillRule", "fill-rule"],
    ["floodColor", "flood-color"],
    ["floodOpacity", "flood-opacity"],
    ["fontFamily", "font-family"],
    ["fontSize", "font-size"],
    ["fontSizeAdjust", "font-size-adjust"],
    ["fontStretch", "font-stretch"],
    ["fontStyle", "font-style"],
    ["fontVariant", "font-variant"],
    ["fontWeight", "font-weight"],
    ["glyphName", "glyph-name"],
    ["glyphOrientationHorizontal", "glyph-orientation-horizontal"],
    ["glyphOrientationVertical", "glyph-orientation-vertical"],
    ["horizAdvX", "horiz-adv-x"],
    ["horizOriginX", "horiz-origin-x"],
    ["imageRendering", "image-rendering"],
    ["letterSpacing", "letter-spacing"],
    ["lightingColor", "lighting-color"],
    ["markerEnd", "marker-end"],
    ["markerMid", "marker-mid"],
    ["markerStart", "marker-start"],
    ["maskType", "mask-type"],
    ["overlinePosition", "overline-position"],
    ["overlineThickness", "overline-thickness"],
    ["paintOrder", "paint-order"],
    ["panose-1", "panose-1"],
    ["pointerEvents", "pointer-events"],
    ["renderingIntent", "rendering-intent"],
    ["shapeRendering", "shape-rendering"],
    ["stopColor", "stop-color"],
    ["stopOpacity", "stop-opacity"],
    ["strikethroughPosition", "strikethrough-position"],
    ["strikethroughThickness", "strikethrough-thickness"],
    ["strokeDasharray", "stroke-dasharray"],
    ["strokeDashoffset", "stroke-dashoffset"],
    ["strokeLinecap", "stroke-linecap"],
    ["strokeLinejoin", "stroke-linejoin"],
    ["strokeMiterlimit", "stroke-miterlimit"],
    ["strokeOpacity", "stroke-opacity"],
    ["strokeWidth", "stroke-width"],
    ["textAnchor", "text-anchor"],
    ["textDecoration", "text-decoration"],
    ["textRendering", "text-rendering"],
    ["transformOrigin", "transform-origin"],
    ["underlinePosition", "underline-position"],
    ["underlineThickness", "underline-thickness"],
    ["unicodeBidi", "unicode-bidi"],
    ["unicodeRange", "unicode-range"],
    ["unitsPerEm", "units-per-em"],
    ["vAlphabetic", "v-alphabetic"],
    ["vHanging", "v-hanging"],
    ["vIdeographic", "v-ideographic"],
    ["vMathematical", "v-mathematical"],
    ["vectorEffect", "vector-effect"],
    ["vertAdvY", "vert-adv-y"],
    ["vertOriginX", "vert-origin-x"],
    ["vertOriginY", "vert-origin-y"],
    ["wordSpacing", "word-spacing"],
    ["writingMode", "writing-mode"],
    ["xmlnsXlink", "xmlns:xlink"],
    ["xHeight", "x-height"]
  ]), vS = /^[\u0000-\u001F ]*j[\r\n\t]*a[\r\n\t]*v[\r\n\t]*a[\r\n\t]*s[\r\n\t]*c[\r\n\t]*r[\r\n\t]*i[\r\n\t]*p[\r\n\t]*t[\r\n\t]*:/i;
  function Ks(e) {
    return vS.test("" + e) ? "javascript:throw new Error('React has blocked a javascript: URL as a security precaution.')" : e;
  }
  function Hn() {
  }
  var dc = null;
  function hc(e) {
    return e = e.target || e.srcElement || window, e.correspondingUseElement && (e = e.correspondingUseElement), e.nodeType === 3 ? e.parentNode : e;
  }
  var sr = null, ur = null;
  function jm(e) {
    var t = nr(e);
    if (t && (e = t.stateNode)) {
      var a = e[qt] || null;
      e: switch (e = t.stateNode, t.type) {
        case "input":
          if (oc(
            e,
            a.value,
            a.defaultValue,
            a.defaultValue,
            a.checked,
            a.defaultChecked,
            a.type,
            a.name
          ), t = a.name, a.type === "radio" && t != null) {
            for (a = e; a.parentNode; ) a = a.parentNode;
            for (a = a.querySelectorAll(
              'input[name="' + hn(
                "" + t
              ) + '"][type="radio"]'
            ), t = 0; t < a.length; t++) {
              var r = a[t];
              if (r !== e && r.form === e.form) {
                var u = r[qt] || null;
                if (!u) throw Error(s(90));
                oc(
                  r,
                  u.value,
                  u.defaultValue,
                  u.defaultValue,
                  u.checked,
                  u.defaultChecked,
                  u.type,
                  u.name
                );
              }
            }
            for (t = 0; t < a.length; t++)
              r = a[t], r.form === e.form && km(r);
          }
          break e;
        case "textarea":
          Vm(e, a.value, a.defaultValue);
          break e;
        case "select":
          t = a.value, t != null && rr(e, !!a.multiple, t, !1);
      }
    }
  }
  var mc = !1;
  function Ym(e, t, a) {
    if (mc) return e(t, a);
    mc = !0;
    try {
      var r = e(t);
      return r;
    } finally {
      if (mc = !1, (sr !== null || ur !== null) && (Ku(), sr && (t = sr, e = ur, ur = sr = null, jm(t), e)))
        for (t = 0; t < e.length; t++) jm(e[t]);
    }
  }
  function pl(e, t) {
    var a = e.stateNode;
    if (a === null) return null;
    var r = a[qt] || null;
    if (r === null) return null;
    a = r[t];
    e: switch (t) {
      case "onClick":
      case "onClickCapture":
      case "onDoubleClick":
      case "onDoubleClickCapture":
      case "onMouseDown":
      case "onMouseDownCapture":
      case "onMouseMove":
      case "onMouseMoveCapture":
      case "onMouseUp":
      case "onMouseUpCapture":
      case "onMouseEnter":
        (r = !r.disabled) || (e = e.type, r = !(e === "button" || e === "input" || e === "select" || e === "textarea")), e = !r;
        break e;
      default:
        e = !1;
    }
    if (e) return null;
    if (a && typeof a != "function")
      throw Error(
        s(231, t, typeof a)
      );
    return a;
  }
  var si = !(typeof window > "u" || typeof window.document > "u" || typeof window.document.createElement > "u"), pc = !1;
  if (si)
    try {
      var gl = {};
      Object.defineProperty(gl, "passive", {
        get: function() {
          pc = !0;
        }
      }), window.addEventListener("test", gl, gl), window.removeEventListener("test", gl, gl);
    } catch {
      pc = !1;
    }
  var Ai = null, gc = null, Qs = null;
  function Fm() {
    if (Qs) return Qs;
    var e, t = gc, a = t.length, r, u = "value" in Ai ? Ai.value : Ai.textContent, o = u.length;
    for (e = 0; e < a && t[e] === u[e]; e++) ;
    var h = a - e;
    for (r = 1; r <= h && t[a - r] === u[o - r]; r++) ;
    return Qs = u.slice(e, 1 < r ? 1 - r : void 0);
  }
  function Zs(e) {
    var t = e.keyCode;
    return "charCode" in e ? (e = e.charCode, e === 0 && t === 13 && (e = 13)) : e = t, e === 10 && (e = 13), 32 <= e || e === 13 ? e : 0;
  }
  function Ps() {
    return !0;
  }
  function Xm() {
    return !1;
  }
  function Ct(e) {
    function t(a, r, u, o, h) {
      this._reactName = a, this._targetInst = u, this.type = r, this.nativeEvent = o, this.target = h, this.currentTarget = null;
      for (var p in e)
        e.hasOwnProperty(p) && (a = e[p], this[p] = a ? a(o) : o[p]);
      return this.isDefaultPrevented = (o.defaultPrevented != null ? o.defaultPrevented : o.returnValue === !1) ? Ps : Xm, this.isPropagationStopped = Xm, this;
    }
    return se(t.prototype, {
      preventDefault: function() {
        this.defaultPrevented = !0;
        var a = this.nativeEvent;
        a && (a.preventDefault ? a.preventDefault() : typeof a.returnValue != "unknown" && (a.returnValue = !1), this.isDefaultPrevented = Ps);
      },
      stopPropagation: function() {
        var a = this.nativeEvent;
        a && (a.stopPropagation ? a.stopPropagation() : typeof a.cancelBubble != "unknown" && (a.cancelBubble = !0), this.isPropagationStopped = Ps);
      },
      persist: function() {
      },
      isPersistent: Ps
    }), t;
  }
  var Mi = {
    eventPhase: 0,
    bubbles: 0,
    cancelable: 0,
    timeStamp: function(e) {
      return e.timeStamp || Date.now();
    },
    defaultPrevented: 0,
    isTrusted: 0
  }, Js = Ct(Mi), yl = se({}, Mi, { view: 0, detail: 0 }), bS = Ct(yl), yc, vc, vl, Ws = se({}, yl, {
    screenX: 0,
    screenY: 0,
    clientX: 0,
    clientY: 0,
    pageX: 0,
    pageY: 0,
    ctrlKey: 0,
    shiftKey: 0,
    altKey: 0,
    metaKey: 0,
    getModifierState: wc,
    button: 0,
    buttons: 0,
    relatedTarget: function(e) {
      return e.relatedTarget === void 0 ? e.fromElement === e.srcElement ? e.toElement : e.fromElement : e.relatedTarget;
    },
    movementX: function(e) {
      return "movementX" in e ? e.movementX : (e !== vl && (vl && e.type === "mousemove" ? (yc = e.screenX - vl.screenX, vc = e.screenY - vl.screenY) : vc = yc = 0, vl = e), yc);
    },
    movementY: function(e) {
      return "movementY" in e ? e.movementY : vc;
    }
  }), Im = Ct(Ws), wS = se({}, Ws, { dataTransfer: 0 }), SS = Ct(wS), _S = se({}, yl, { relatedTarget: 0 }), bc = Ct(_S), xS = se({}, Mi, {
    animationName: 0,
    elapsedTime: 0,
    pseudoElement: 0
  }), ES = Ct(xS), TS = se({}, Mi, {
    clipboardData: function(e) {
      return "clipboardData" in e ? e.clipboardData : window.clipboardData;
    }
  }), zS = Ct(TS), AS = se({}, Mi, { data: 0 }), Km = Ct(AS), MS = {
    Esc: "Escape",
    Spacebar: " ",
    Left: "ArrowLeft",
    Up: "ArrowUp",
    Right: "ArrowRight",
    Down: "ArrowDown",
    Del: "Delete",
    Win: "OS",
    Menu: "ContextMenu",
    Apps: "ContextMenu",
    Scroll: "ScrollLock",
    MozPrintableKey: "Unidentified"
  }, NS = {
    8: "Backspace",
    9: "Tab",
    12: "Clear",
    13: "Enter",
    16: "Shift",
    17: "Control",
    18: "Alt",
    19: "Pause",
    20: "CapsLock",
    27: "Escape",
    32: " ",
    33: "PageUp",
    34: "PageDown",
    35: "End",
    36: "Home",
    37: "ArrowLeft",
    38: "ArrowUp",
    39: "ArrowRight",
    40: "ArrowDown",
    45: "Insert",
    46: "Delete",
    112: "F1",
    113: "F2",
    114: "F3",
    115: "F4",
    116: "F5",
    117: "F6",
    118: "F7",
    119: "F8",
    120: "F9",
    121: "F10",
    122: "F11",
    123: "F12",
    144: "NumLock",
    145: "ScrollLock",
    224: "Meta"
  }, OS = {
    Alt: "altKey",
    Control: "ctrlKey",
    Meta: "metaKey",
    Shift: "shiftKey"
  };
  function RS(e) {
    var t = this.nativeEvent;
    return t.getModifierState ? t.getModifierState(e) : (e = OS[e]) ? !!t[e] : !1;
  }
  function wc() {
    return RS;
  }
  var CS = se({}, yl, {
    key: function(e) {
      if (e.key) {
        var t = MS[e.key] || e.key;
        if (t !== "Unidentified") return t;
      }
      return e.type === "keypress" ? (e = Zs(e), e === 13 ? "Enter" : String.fromCharCode(e)) : e.type === "keydown" || e.type === "keyup" ? NS[e.keyCode] || "Unidentified" : "";
    },
    code: 0,
    location: 0,
    ctrlKey: 0,
    shiftKey: 0,
    altKey: 0,
    metaKey: 0,
    repeat: 0,
    locale: 0,
    getModifierState: wc,
    charCode: function(e) {
      return e.type === "keypress" ? Zs(e) : 0;
    },
    keyCode: function(e) {
      return e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
    },
    which: function(e) {
      return e.type === "keypress" ? Zs(e) : e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
    }
  }), DS = Ct(CS), US = se({}, Ws, {
    pointerId: 0,
    width: 0,
    height: 0,
    pressure: 0,
    tangentialPressure: 0,
    tiltX: 0,
    tiltY: 0,
    twist: 0,
    pointerType: 0,
    isPrimary: 0
  }), Qm = Ct(US), $S = se({}, Mi, { submitter: 0 }), LS = Ct($S), kS = se({}, yl, {
    touches: 0,
    targetTouches: 0,
    changedTouches: 0,
    altKey: 0,
    metaKey: 0,
    ctrlKey: 0,
    shiftKey: 0,
    getModifierState: wc
  }), GS = Ct(kS), VS = se({}, Mi, {
    propertyName: 0,
    elapsedTime: 0,
    pseudoElement: 0
  }), BS = Ct(VS), qS = se({}, Ws, {
    deltaX: function(e) {
      return "deltaX" in e ? e.deltaX : "wheelDeltaX" in e ? -e.wheelDeltaX : 0;
    },
    deltaY: function(e) {
      return "deltaY" in e ? e.deltaY : "wheelDeltaY" in e ? -e.wheelDeltaY : "wheelDelta" in e ? -e.wheelDelta : 0;
    },
    deltaZ: 0,
    deltaMode: 0
  }), HS = Ct(qS), jS = se({}, Mi, {
    newState: 0,
    oldState: 0,
    source: 0
  }), YS = Ct(jS), FS = [9, 13, 27, 32], Sc = si && "CompositionEvent" in window, bl = null;
  si && "documentMode" in document && (bl = document.documentMode);
  var XS = si && "TextEvent" in window && !bl, Zm = si && (!Sc || bl && 8 < bl && 11 >= bl), Pm = " ", Jm = !1;
  function Wm(e, t) {
    switch (e) {
      case "keyup":
        return FS.indexOf(t.keyCode) !== -1;
      case "keydown":
        return t.keyCode !== 229;
      case "keypress":
      case "mousedown":
      case "focusout":
        return !0;
      default:
        return !1;
    }
  }
  function ep(e) {
    return e = e.detail, typeof e == "object" && "data" in e ? e.data : null;
  }
  var or = !1;
  function IS(e, t) {
    switch (e) {
      case "compositionend":
        return ep(t);
      case "keypress":
        return t.which !== 32 ? null : (Jm = !0, Pm);
      case "textInput":
        return e = t.data, e === Pm && Jm ? null : e;
      default:
        return null;
    }
  }
  function KS(e, t) {
    if (or)
      return e === "compositionend" || !Sc && Wm(e, t) ? (e = Fm(), Qs = gc = Ai = null, or = !1, e) : null;
    switch (e) {
      case "paste":
        return null;
      case "keypress":
        if (!(t.ctrlKey || t.altKey || t.metaKey) || t.ctrlKey && t.altKey) {
          if (t.char && 1 < t.char.length)
            return t.char;
          if (t.which) return String.fromCharCode(t.which);
        }
        return null;
      case "compositionend":
        return Zm && t.locale !== "ko" ? null : t.data;
      default:
        return null;
    }
  }
  var QS = {
    color: !0,
    date: !0,
    datetime: !0,
    "datetime-local": !0,
    email: !0,
    month: !0,
    number: !0,
    password: !0,
    range: !0,
    search: !0,
    tel: !0,
    text: !0,
    time: !0,
    url: !0,
    week: !0
  };
  function tp(e) {
    var t = e && e.nodeName && e.nodeName.toLowerCase();
    return t === "input" ? !!QS[e.type] : t === "textarea";
  }
  function np(e, t, a, r) {
    sr ? ur ? ur.push(r) : ur = [r] : sr = r, t = eo(t, "onChange"), 0 < t.length && (a = new Js(
      "onChange",
      "change",
      null,
      a,
      r
    ), e.push({ event: a, listeners: t }));
  }
  var wl = null, Sl = null;
  function ZS(e) {
    jy(e, 0);
  }
  function eu(e) {
    var t = ml(e);
    if (km(t)) return e;
  }
  function ip(e, t) {
    if (e === "change") return t;
  }
  var ap = !1;
  if (si) {
    var _c;
    if (si) {
      var xc = "oninput" in document;
      if (!xc) {
        var rp = document.createElement("div");
        rp.setAttribute("oninput", "return;"), xc = typeof rp.oninput == "function";
      }
      _c = xc;
    } else _c = !1;
    ap = _c && (!document.documentMode || 9 < document.documentMode);
  }
  function lp() {
    wl && (wl.detachEvent("onpropertychange", sp), Sl = wl = null);
  }
  function sp(e) {
    if (e.propertyName === "value" && eu(Sl)) {
      var t = [];
      np(
        t,
        Sl,
        e,
        hc(e)
      ), Ym(ZS, t);
    }
  }
  function PS(e, t, a) {
    e === "focusin" ? (lp(), wl = t, Sl = a, wl.attachEvent("onpropertychange", sp)) : e === "focusout" && lp();
  }
  function JS(e) {
    if (e === "selectionchange" || e === "keyup" || e === "keydown")
      return eu(Sl);
  }
  function WS(e, t) {
    if (e === "click") return eu(t);
  }
  function e1(e, t) {
    if (e === "input" || e === "change")
      return eu(t);
  }
  function t1(e, t) {
    return e === t && (e !== 0 || 1 / e === 1 / t) || e !== e && t !== t;
  }
  var nn = typeof Object.is == "function" ? Object.is : t1;
  function _l(e, t) {
    if (nn(e, t)) return !0;
    if (typeof e != "object" || e === null || typeof t != "object" || t === null)
      return !1;
    var a = Object.keys(e), r = Object.keys(t);
    if (a.length !== r.length) return !1;
    for (r = 0; r < a.length; r++) {
      var u = a[r];
      if (!nc.call(t, u) || !nn(e[u], t[u]))
        return !1;
    }
    return !0;
  }
  function Ec(e) {
    if (e = e || (typeof document < "u" ? document : void 0), typeof e > "u") return null;
    try {
      return e.activeElement || e.body;
    } catch {
      return e.body;
    }
  }
  function up(e) {
    for (; e && e.firstChild; ) e = e.firstChild;
    return e;
  }
  function op(e, t) {
    var a = up(e);
    e = 0;
    for (var r; a; ) {
      if (a.nodeType === 3) {
        if (r = e + a.textContent.length, e <= t && r >= t)
          return { node: a, offset: t - e };
        e = r;
      }
      e: {
        for (; a; ) {
          if (a.nextSibling) {
            a = a.nextSibling;
            break e;
          }
          a = a.parentNode;
        }
        a = void 0;
      }
      a = up(a);
    }
  }
  function cp(e, t) {
    return e && t ? e === t ? !0 : e && e.nodeType === 3 ? !1 : t && t.nodeType === 3 ? cp(e, t.parentNode) : "contains" in e ? e.contains(t) : e.compareDocumentPosition ? !!(e.compareDocumentPosition(t) & 16) : !1 : !1;
  }
  function fp(e) {
    e = e != null && e.ownerDocument != null && e.ownerDocument.defaultView != null ? e.ownerDocument.defaultView : window;
    for (var t = Ec(e.document); t instanceof e.HTMLIFrameElement; ) {
      try {
        var a = typeof t.contentWindow.location.href == "string";
      } catch {
        a = !1;
      }
      if (a) e = t.contentWindow;
      else break;
      t = Ec(e.document);
    }
    return t;
  }
  function Tc(e) {
    var t = e && e.nodeName && e.nodeName.toLowerCase();
    return t && (t === "input" && (e.type === "text" || e.type === "search" || e.type === "tel" || e.type === "url" || e.type === "password") || t === "textarea" || e.contentEditable === "true");
  }
  var n1 = si && "documentMode" in document && 11 >= document.documentMode, cr = null, zc = null, xl = null, Ac = !1;
  function dp(e, t, a) {
    var r = a.window === a ? a.document : a.nodeType === 9 ? a : a.ownerDocument;
    Ac || cr == null || cr !== Ec(r) || (r = cr, "selectionStart" in r && Tc(r) ? r = { start: r.selectionStart, end: r.selectionEnd } : (r = (r.ownerDocument && r.ownerDocument.defaultView || window).getSelection(), r = {
      anchorNode: r.anchorNode,
      anchorOffset: r.anchorOffset,
      focusNode: r.focusNode,
      focusOffset: r.focusOffset
    }), xl && _l(xl, r) || (xl = r, r = eo(zc, "onSelect"), 0 < r.length && (t = new Js(
      "onSelect",
      "select",
      null,
      t,
      a
    ), e.push({ event: t, listeners: r }), t.target = cr)));
  }
  function wa(e, t) {
    var a = {};
    return a[e.toLowerCase()] = t.toLowerCase(), a["Webkit" + e] = "webkit" + t, a["Moz" + e] = "moz" + t, a;
  }
  var fr = {
    animationend: wa("Animation", "AnimationEnd"),
    animationiteration: wa("Animation", "AnimationIteration"),
    animationstart: wa("Animation", "AnimationStart"),
    transitionrun: wa("Transition", "TransitionRun"),
    transitionstart: wa("Transition", "TransitionStart"),
    transitioncancel: wa("Transition", "TransitionCancel"),
    transitionend: wa("Transition", "TransitionEnd")
  }, Mc = {}, hp = {};
  si && (hp = document.createElement("div").style, "AnimationEvent" in window || (delete fr.animationend.animation, delete fr.animationiteration.animation, delete fr.animationstart.animation), "TransitionEvent" in window || delete fr.transitionend.transition);
  function Sa(e) {
    if (Mc[e]) return Mc[e];
    if (!fr[e]) return e;
    var t = fr[e], a;
    for (a in t)
      if (t.hasOwnProperty(a) && a in hp)
        return Mc[e] = t[a];
    return e;
  }
  var mp = Sa("animationend"), pp = Sa("animationiteration"), gp = Sa("animationstart"), i1 = Sa("transitionrun"), a1 = Sa("transitionstart"), r1 = Sa("transitioncancel"), yp = Sa("transitionend"), vp = /* @__PURE__ */ new Map(), Nc = "abort auxClick beforeToggle cancel canPlay canPlayThrough click close contextMenu copy cut drag dragEnd dragEnter dragExit dragLeave dragOver dragStart drop durationChange emptied encrypted ended error fullscreenChange fullscreenError gotPointerCapture input invalid keyDown keyPress keyUp load loadedData loadedMetadata loadStart lostPointerCapture mouseDown mouseMove mouseOut mouseOver mouseUp paste pause play playing pointerCancel pointerDown pointerMove pointerOut pointerOver pointerUp progress rateChange reset resize seeked seeking stalled submit suspend timeUpdate touchCancel touchEnd touchStart volumeChange scroll toggle touchMove waiting wheel".split(
    " "
  );
  Nc.push("scrollEnd");
  function On(e, t) {
    vp.set(e, t), ba(t, [e]);
  }
  var l1 = 0;
  function ui(e, t) {
    if (e.name != null && e.name !== "auto") return e.name;
    if (t.autoName !== null) return t.autoName;
    e = Un.identifierPrefix;
    var a = l1++;
    return e = "_" + e + "t_" + a.toString(32) + "_", t.autoName = e;
  }
  function bp(e) {
    if (e == null || typeof e == "string")
      return e;
    var t = null, a = Rr;
    if (a !== null)
      for (var r = 0; r < a.length; r++) {
        var u = e[a[r]];
        if (u != null) {
          if (u === "none") return "none";
          t = t == null ? u : t + (" " + u);
        }
      }
    return t ?? e.default;
  }
  function oi(e, t) {
    return e = bp(e), t = bp(t), t == null ? e === "auto" ? null : e : t === "auto" ? null : t;
  }
  var tu = typeof reportError == "function" ? reportError : function(e) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var t = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof e == "object" && e !== null && typeof e.message == "string" ? String(e.message) : String(e),
        error: e
      });
      if (!window.dispatchEvent(t)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", e);
      return;
    }
    console.error(e);
  }, mn = [], dr = 0, Oc = 0;
  function nu() {
    for (var e = dr, t = Oc = dr = 0; t < e; ) {
      var a = mn[t];
      mn[t++] = null;
      var r = mn[t];
      mn[t++] = null;
      var u = mn[t];
      mn[t++] = null;
      var o = mn[t];
      if (mn[t++] = null, r !== null && u !== null) {
        var h = r.pending;
        h === null ? u.next = u : (u.next = h.next, h.next = u), r.pending = u;
      }
      o !== 0 && wp(a, u, o);
    }
  }
  function iu(e, t, a, r) {
    mn[dr++] = e, mn[dr++] = t, mn[dr++] = a, mn[dr++] = r, Oc |= r, e.lanes |= r, e = e.alternate, e !== null && (e.lanes |= r);
  }
  function Rc(e, t, a, r) {
    return iu(e, t, a, r), au(e);
  }
  function _a(e, t) {
    return iu(e, null, null, t), au(e);
  }
  function wp(e, t, a) {
    e.lanes |= a;
    var r = e.alternate;
    r !== null && (r.lanes |= a);
    for (var u = !1, o = e.return; o !== null; )
      o.childLanes |= a, r = o.alternate, r !== null && (r.childLanes |= a), o.tag === 22 && (e = o.stateNode, e === null || e._visibility & 1 || (u = !0)), e = o, o = o.return;
    return e.tag === 3 ? (o = e.stateNode, u && t !== null && (u = 31 - en(a), e = o.hiddenUpdates, r = e[u], r === null ? e[u] = [t] : r.push(t), t.lane = a | 536870912), o) : null;
  }
  function au(e) {
    if (50 < Fl)
      throw Fl = 0, Iu = null, Error(s(185));
    for (var t = e.return; t !== null; )
      e = t, t = e.return;
    return e.tag === 3 ? e.stateNode : null;
  }
  var hr = {};
  function s1(e, t, a, r) {
    this.tag = e, this.key = a, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = t, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = r, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
  }
  function Ht(e, t, a, r) {
    return new s1(e, t, a, r);
  }
  function Cc(e) {
    return e = e.prototype, !(!e || !e.isReactComponent);
  }
  function ci(e, t) {
    var a = e.alternate;
    return a === null ? (a = Ht(
      e.tag,
      t,
      e.key,
      e.mode
    ), a.elementType = e.elementType, a.type = e.type, a.stateNode = e.stateNode, a.alternate = e, e.alternate = a) : (a.pendingProps = t, a.type = e.type, a.flags = 0, a.subtreeFlags = 0, a.deletions = null), a.flags = e.flags & 1206910976, a.childLanes = e.childLanes, a.lanes = e.lanes, a.child = e.child, a.memoizedProps = e.memoizedProps, a.memoizedState = e.memoizedState, a.updateQueue = e.updateQueue, t = e.dependencies, a.dependencies = t === null ? null : { lanes: t.lanes, firstContext: t.firstContext }, a.sibling = e.sibling, a.index = e.index, a.ref = e.ref, a.refCleanup = e.refCleanup, a;
  }
  function Sp(e, t) {
    e.flags &= 1206910978;
    var a = e.alternate;
    return a === null ? (e.childLanes = 0, e.lanes = t, e.child = null, e.subtreeFlags = 0, e.memoizedProps = null, e.memoizedState = null, e.updateQueue = null, e.dependencies = null, e.stateNode = null) : (e.childLanes = a.childLanes, e.lanes = a.lanes, e.child = a.child, e.subtreeFlags = 0, e.deletions = null, e.memoizedProps = a.memoizedProps, e.memoizedState = a.memoizedState, e.updateQueue = a.updateQueue, e.type = a.type, t = a.dependencies, e.dependencies = t === null ? null : {
      lanes: t.lanes,
      firstContext: t.firstContext
    }), e;
  }
  function ru(e, t, a, r, u, o) {
    var h = 0;
    if (r = e, typeof r == "function") Cc(r) && (h = 1);
    else if (typeof r == "string")
      h = $2(
        e,
        a,
        Pt.current
      ) ? 26 : e === "html" || e === "head" || e === "body" ? 27 : 5;
    else
      e: switch (r) {
        case yt:
          return e = Ht(31, a, t, u), e.elementType = yt, e.lanes = o, e;
        case nt:
          return xa(a.children, u, o, t);
        case Je:
          h = 8, u |= 24;
          break;
        case it:
          return e = Ht(12, a, t, u | 2), e.elementType = it, e.lanes = o, e;
        case le:
          return e = Ht(13, a, t, u), e.elementType = le, e.lanes = o, e;
        case re:
          return e = Ht(19, a, t, u), e.elementType = re, e.lanes = o, e;
        case vt:
        case g:
          return e = u | 32, e = Ht(30, a, t, e), e.elementType = g, e.lanes = o, e.stateNode = {
            autoName: null,
            paired: null,
            clones: null,
            ref: null
          }, e;
        default:
          if (typeof r == "object" && r !== null)
            switch (r.$$typeof) {
              case Ge:
                h = 10;
                break e;
              case Vt:
                h = 9;
                break e;
              case Q:
                h = 11;
                break e;
              case _e:
                h = 14;
                break e;
              case ye:
                h = 16, r = null;
                break e;
            }
          h = 29, a = Error(
            s(130, e === null ? "null" : typeof e, "")
          ), r = null;
      }
    return t = Ht(h, a, t, u), t.elementType = e, t.type = r, t.lanes = o, t;
  }
  function xa(e, t, a, r) {
    return e = Ht(7, e, r, t), e.lanes = a, e;
  }
  function Dc(e, t, a) {
    return e = Ht(6, e, null, t), e.lanes = a, e;
  }
  function _p(e) {
    var t = Ht(18, null, null, 0);
    return t.stateNode = e, t;
  }
  function Uc(e, t, a) {
    return t = Ht(
      4,
      e.children !== null ? e.children : [],
      e.key,
      t
    ), t.lanes = a, t.stateNode = {
      containerInfo: e.containerInfo,
      pendingChildren: null,
      implementation: e.implementation
    }, t;
  }
  var xp = /* @__PURE__ */ new WeakMap();
  function pn(e, t) {
    if (typeof e == "object" && e !== null) {
      var a = xp.get(e);
      return a !== void 0 ? a : (t = {
        value: e,
        source: t,
        stack: ym(t)
      }, xp.set(e, t), t);
    }
    return {
      value: e,
      source: t,
      stack: ym(t)
    };
  }
  var mr = [], pr = 0, lu = null, El = 0, gn = [], yn = 0, Ni = null, jn = 1, Yn = "";
  function fi(e, t) {
    mr[pr++] = El, mr[pr++] = lu, lu = e, El = t;
  }
  function Ep(e, t, a) {
    gn[yn++] = jn, gn[yn++] = Yn, gn[yn++] = Ni, Ni = e;
    var r = jn;
    e = Yn;
    var u = 32 - en(r) - 1;
    r &= ~(1 << u), a += 1;
    var o = 32 - en(t) + u;
    if (30 < o) {
      var h = u - u % 5;
      o = (r & (1 << h) - 1).toString(32), r >>= h, u -= h, jn = 1 << 32 - en(t) + u | a << u | r, Yn = o + e;
    } else
      jn = 1 << o | a << u | r, Yn = e;
  }
  function su(e) {
    e.return !== null && (fi(e, 1), Ep(e, 1, 0));
  }
  function $c(e) {
    for (; e === lu; )
      lu = mr[--pr], mr[pr] = null, El = mr[--pr], mr[pr] = null;
    for (; e === Ni; )
      Ni = gn[--yn], gn[yn] = null, Yn = gn[--yn], gn[yn] = null, jn = gn[--yn], gn[yn] = null;
  }
  function Tp(e, t) {
    gn[yn++] = jn, gn[yn++] = Yn, gn[yn++] = Ni, jn = t.id, Yn = t.overflow, Ni = e;
  }
  var dt = null, qe = null, ge = !1, Oi = null, vn = !1, Lc = Error(s(519));
  function Ri(e) {
    var t = Error(
      s(
        418,
        1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
        ""
      )
    );
    throw Tl(pn(t, e)), Lc;
  }
  function zp(e) {
    var t = e.stateNode, a = e.type, r = e.memoizedProps;
    switch (t[wt] = e, t[qt] = r, a) {
      case "dialog":
        be("cancel", t), be("close", t);
        break;
      case "iframe":
      case "object":
      case "embed":
        be("load", t);
        break;
      case "video":
      case "audio":
        for (a = 0; a < Il.length; a++)
          be(Il[a], t);
        break;
      case "source":
        be("error", t);
        break;
      case "img":
      case "image":
      case "link":
        be("error", t), be("load", t);
        break;
      case "details":
        be("toggle", t);
        break;
      case "input":
        be("invalid", t), Gm(
          t,
          r.value,
          r.defaultValue,
          r.checked,
          r.defaultChecked,
          r.type,
          r.name,
          !0
        );
        break;
      case "select":
        be("invalid", t);
        break;
      case "textarea":
        be("invalid", t), Bm(t, r.value, r.defaultValue, r.children);
    }
    a = r.children, typeof a != "string" && typeof a != "number" && typeof a != "bigint" || t.textContent === "" + a || r.suppressHydrationWarning === !0 || Iy(t.textContent, a) ? (r.popover != null && (be("beforetoggle", t), be("toggle", t)), r.onScroll != null && be("scroll", t), r.onScrollEnd != null && be("scrollend", t), r.onClick != null && (t.onclick = Hn), t = !0) : t = !1, t || Ri(e, !0);
  }
  function uu(e) {
    for (dt = e.return; dt; )
      switch (dt.tag) {
        case 5:
        case 31:
        case 13:
          vn = !1;
          return;
        case 27:
        case 3:
          vn = !0;
          return;
        default:
          dt = dt.return;
      }
  }
  function gr(e) {
    if (e !== dt) return !1;
    if (!ge) return uu(e), ge = !0, !1;
    var t = e.tag, a;
    if ((a = t !== 3 && t !== 27) && ((a = t === 5) && (a = e.type, a = !(a !== "form" && a !== "button") || hd(e.type, e.memoizedProps)), a = !a), a && qe && Ri(e), uu(e), t === 13) {
      if (e = e.memoizedState, e = e !== null ? e.dehydrated : null, !e) throw Error(s(317));
      qe = dv(e);
    } else if (t === 31) {
      if (e = e.memoizedState, e = e !== null ? e.dehydrated : null, !e) throw Error(s(317));
      qe = dv(e);
    } else
      t === 27 ? (t = qe, Ii(e.type) ? (e = _d, _d = null, qe = e) : qe = t) : qe = dt ? wn(e.stateNode.nextSibling) : null;
    return !0;
  }
  function Ea() {
    qe = dt = null, ge = !1;
  }
  function kc() {
    var e = Oi;
    return e !== null && (Ft === null ? Ft = e : Ft.push.apply(
      Ft,
      e
    ), Oi = null), e;
  }
  function Tl(e) {
    Oi === null ? Oi = [e] : Oi.push(e);
  }
  var Gc = bt(null), Ta = null, di = null;
  function Ci(e, t, a) {
    Oe(Gc, t._currentValue), t._currentValue = a;
  }
  function hi(e) {
    e._currentValue = Gc.current, Ye(Gc);
  }
  function ou(e, t, a) {
    for (; e !== null; ) {
      var r = e.alternate;
      if ((e.childLanes & t) !== t ? (e.childLanes |= t, r !== null && (r.childLanes |= t)) : r !== null && (r.childLanes & t) !== t && (r.childLanes |= t), e === a) break;
      e = e.return;
    }
  }
  function Vc(e, t, a, r) {
    var u = e.child;
    for (u !== null && (u.return = e); u !== null; ) {
      var o = u.dependencies;
      if (o !== null) {
        var h = u.child;
        o = o.firstContext;
        e: for (; o !== null; ) {
          var p = o;
          o = u;
          for (var S = 0; S < t.length; S++)
            if (p.context === t[S]) {
              o.lanes |= a, p = o.alternate, p !== null && (p.lanes |= a), ou(
                o.return,
                a,
                e
              ), r || (h = null);
              break e;
            }
          o = p.next;
        }
      } else if (u.tag === 18) {
        if (h = u.return, h === null) throw Error(s(341));
        h.lanes |= a, o = h.alternate, o !== null && (o.lanes |= a), ou(h, a, e), h = null;
      } else
        u.tag === 13 && u.memoizedState !== null && u.memoizedState.dehydrated === null ? (u.lanes |= a, h = u.alternate, h !== null && (h.lanes |= a), ou(
          u.return,
          a,
          e
        ), h = u.child, h = h !== null ? h.sibling : null) : h = u.child;
      if (h !== null) h.return = u;
      else
        for (h = u; h !== null; ) {
          if (h === e) {
            h = null;
            break;
          }
          if (u = h.sibling, u !== null) {
            u.return = h.return, h = u;
            break;
          }
          h = h.return;
        }
      u = h;
    }
  }
  function za(e, t, a, r) {
    e = null;
    for (var u = t, o = !1; u !== null; ) {
      if (!o) {
        if ((u.flags & 524288) !== 0) o = !0;
        else if ((u.flags & 262144) !== 0) break;
      }
      if (u.tag === 10) {
        var h = u.alternate;
        if (h === null) throw Error(s(387));
        if (h = h.memoizedProps, h !== null) {
          var p = u.type;
          nn(u.pendingProps.value, h.value) || (e !== null ? e.push(p) : e = [p]);
        }
      } else if (u === Ei.current) {
        if (h = u.alternate, h === null) throw Error(s(387));
        h.memoizedState.memoizedState !== u.memoizedState.memoizedState && (e !== null ? e.push(qr) : e = [qr]);
      }
      u = u.return;
    }
    return e !== null && Vc(
      t,
      e,
      a,
      r
    ), t.flags |= 262144, e !== null;
  }
  function cu(e) {
    for (e = e.firstContext; e !== null; ) {
      if (!nn(
        e.context._currentValue,
        e.memoizedValue
      ))
        return !0;
      e = e.next;
    }
    return !1;
  }
  function Aa(e) {
    Ta = e, di = null, e = e.dependencies, e !== null && (e.firstContext = null);
  }
  function St(e) {
    return Ap(Ta, e);
  }
  function fu(e, t) {
    return Ta === null && Aa(e), Ap(e, t);
  }
  function Ap(e, t) {
    var a = t._currentValue;
    if (t = { context: t, memoizedValue: a, next: null }, di === null) {
      if (e === null) throw Error(s(308));
      di = t, e.dependencies = { lanes: 0, firstContext: t }, e.flags |= 524288;
    } else di = di.next = t;
    return a;
  }
  var u1 = typeof AbortController < "u" ? AbortController : function() {
    var e = [], t = this.signal = {
      aborted: !1,
      addEventListener: function(a, r) {
        e.push(r);
      }
    };
    this.abort = function() {
      t.aborted = !0, e.forEach(function(a) {
        return a();
      });
    };
  }, o1 = i.unstable_scheduleCallback, c1 = i.unstable_NormalPriority, at = {
    $$typeof: Ge,
    Consumer: null,
    Provider: null,
    _currentValue: null,
    _currentValue2: null,
    _threadCount: 0
  };
  function Bc() {
    return {
      controller: new u1(),
      data: /* @__PURE__ */ new Map(),
      refCount: 0
    };
  }
  function zl(e) {
    e.refCount--, e.refCount === 0 && o1(c1, function() {
      e.controller.abort();
    });
  }
  function Mp(e, t) {
    if ((e.pendingLanes & 4194048) !== 0) {
      var a = e.transitionTypes;
      for (a === null && (a = e.transitionTypes = []), e = 0; e < t.length; e++) {
        var r = t[e];
        a.indexOf(r) === -1 && a.push(r);
      }
    }
  }
  var Al = null;
  function f1(e) {
    var t = e.transitionTypes;
    return e.transitionTypes = null, t;
  }
  var Ml = null, qc = 0, Ma = 0, yr = null;
  function d1(e, t) {
    if (Ml === null) {
      var a = Ml = [];
      qc = 0, Ma = ad(), yr = {
        status: "pending",
        value: void 0,
        then: function(r) {
          a.push(r);
        }
      };
    }
    return qc++, t.then(Np, Np), t;
  }
  function Np() {
    if (--qc === 0 && (Al = null, Ml !== null)) {
      yr !== null && (yr.status = "fulfilled");
      var e = Ml;
      Ml = null, Ma = 0, yr = null;
      for (var t = 0; t < e.length; t++) (0, e[t])();
    }
  }
  function h1(e, t) {
    var a = [], r = {
      status: "pending",
      value: null,
      reason: null,
      then: function(u) {
        a.push(u);
      }
    };
    return e.then(
      function() {
        r.status = "fulfilled", r.value = t;
        for (var u = 0; u < a.length; u++) (0, a[u])(t);
      },
      function(u) {
        for (r.status = "rejected", r.reason = u, u = 0; u < a.length; u++)
          (0, a[u])(void 0);
      }
    ), r;
  }
  var Op = B.S;
  B.S = function(e, t) {
    if (_y = Jt(), typeof t == "object" && t !== null && typeof t.then == "function" && d1(e, t), Al !== null)
      for (var a = $r; a !== null; )
        Mp(a, Al), a = a.next;
    if (a = e.types, a !== null) {
      for (var r = $r; r !== null; )
        Mp(r, a), r = r.next;
      if (Ma !== 0) {
        r = Al, r === null && (r = Al = []);
        for (var u = 0; u < a.length; u++) {
          var o = a[u];
          r.indexOf(o) === -1 && r.push(o);
        }
      }
    }
    Op !== null && Op(e, t);
  };
  var Na = bt(null);
  function Hc() {
    var e = Na.current;
    return e !== null ? e : Ve.pooledCache;
  }
  function du(e, t) {
    t === null ? Oe(Na, Na.current) : Oe(Na, t.pool);
  }
  function Rp() {
    var e = Hc();
    return e === null ? null : { parent: at._currentValue, pool: e };
  }
  var vr = Error(s(460)), jc = Error(s(474)), hu = Error(s(542)), mu = { then: function() {
  } };
  function Cp(e) {
    return e = e.status, e === "fulfilled" || e === "rejected";
  }
  function Dp(e, t, a) {
    switch (a = e[a], a === void 0 ? e.push(t) : a !== t && (t.then(Hn, Hn), t = a), t.status) {
      case "fulfilled":
        return t.value;
      case "rejected":
        throw e = t.reason, $p(e), e === void 0 && !("reason" in t) ? Error(s(600)) : e;
      default:
        if (typeof t.status == "string") t.then(Hn, Hn);
        else {
          if (e = Ve, e !== null && 100 < e.shellSuspendCounter)
            throw Error(s(482));
          e = t, e.status = "pending", e.then(
            function(r) {
              if (t.status === "pending") {
                var u = t;
                u.status = "fulfilled", u.value = r;
              }
            },
            function(r) {
              if (t.status === "pending") {
                var u = t;
                u.status = "rejected", u.reason = r;
              }
            }
          );
        }
        switch (t.status) {
          case "fulfilled":
            return t.value;
          case "rejected":
            throw e = t.reason, $p(e), e;
        }
        throw Ra = t, vr;
    }
  }
  function Oa(e) {
    try {
      var t = e._init;
      return t(e._payload);
    } catch (a) {
      throw a !== null && typeof a == "object" && typeof a.then == "function" ? (Ra = a, vr) : a;
    }
  }
  var Ra = null;
  function Up() {
    if (Ra === null) throw Error(s(459));
    var e = Ra;
    return Ra = null, e;
  }
  function $p(e) {
    if (e === vr || e === hu)
      throw Error(s(483));
  }
  var br = null, Nl = 0;
  function pu(e) {
    var t = Nl;
    return Nl += 1, br === null && (br = []), Dp(br, e, t);
  }
  function Di(e, t) {
    t = t.props.ref, e.ref = t !== void 0 ? t : null;
  }
  function gu(e, t) {
    throw t.$$typeof === pe ? Error(s(525)) : (e = Object.prototype.toString.call(t), Error(
      s(
        31,
        e === "[object Object]" ? "object with keys {" + Object.keys(t).join(", ") + "}" : e
      )
    ));
  }
  function Lp(e) {
    function t(A, _) {
      if (e) {
        var N = A.deletions;
        N === null ? (A.deletions = [_], A.flags |= 16) : N.push(_);
      }
    }
    function a(A, _) {
      if (!e) return null;
      for (; _ !== null; )
        t(A, _), _ = _.sibling;
      return null;
    }
    function r(A) {
      for (var _ = /* @__PURE__ */ new Map(); A !== null; )
        A.key === null ? _.set(A.index, A) : _.set(A.key, A), A = A.sibling;
      return _;
    }
    function u(A, _) {
      return A = ci(A, _), A.index = 0, A.sibling = null, A;
    }
    function o(A, _, N) {
      return A.index = N, e ? (N = A.alternate, N !== null ? (N = N.index, N < _ ? (A.flags |= 2, _) : N) : (A.flags |= 134217730, _)) : (A.flags |= 1048576, _);
    }
    function h(A) {
      return e && A.alternate === null && (A.flags |= 134217730), A;
    }
    function p(A, _, N, $) {
      return _ === null || _.tag !== 6 ? (_ = Dc(N, A.mode, $), _.return = A, _) : (_ = u(_, N), _.return = A, _);
    }
    function S(A, _, N, $) {
      var J = N.type;
      return J === nt ? (A = C(
        A,
        _,
        N.props.children,
        $,
        N.key
      ), Di(A, N), A) : _ !== null && (_.elementType === J || typeof J == "object" && J !== null && J.$$typeof === ye && Oa(J) === _.type) ? (_ = u(_, N.props), Di(_, N), _.return = A, _) : (_ = ru(
        N.type,
        N.key,
        N.props,
        null,
        A.mode,
        $
      ), Di(_, N), _.return = A, _);
    }
    function M(A, _, N, $) {
      return _ === null || _.tag !== 4 || _.stateNode.containerInfo !== N.containerInfo || _.stateNode.implementation !== N.implementation ? (_ = Uc(N, A.mode, $), _.return = A, _) : (_ = u(_, N.children || []), _.return = A, _);
    }
    function C(A, _, N, $, J) {
      return _ === null || _.tag !== 7 ? (_ = xa(
        N,
        A.mode,
        $,
        J
      ), _.return = A, _) : (_ = u(_, N), _.return = A, _);
    }
    function L(A, _, N) {
      if (typeof _ == "string" && _ !== "" || typeof _ == "number" || typeof _ == "bigint")
        return _ = Dc(
          "" + _,
          A.mode,
          N
        ), _.return = A, _;
      if (typeof _ == "object" && _ !== null) {
        switch (_.$$typeof) {
          case tt:
            return N = ru(
              _.type,
              _.key,
              _.props,
              null,
              A.mode,
              N
            ), Di(N, _), N.return = A, N;
          case ot:
            return _ = Uc(
              _,
              A.mode,
              N
            ), _.return = A, _;
          case ye:
            return _ = Oa(_), L(A, _, N);
        }
        if (Z(_) || k(_))
          return _ = xa(
            _,
            A.mode,
            N,
            null
          ), _.return = A, _;
        if (typeof _.then == "function")
          return L(A, pu(_), N);
        if (_.$$typeof === Ge)
          return L(
            A,
            fu(A, _),
            N
          );
        gu(A, _);
      }
      return null;
    }
    function z(A, _, N, $) {
      var J = _ !== null ? _.key : null;
      if (typeof N == "string" && N !== "" || typeof N == "number" || typeof N == "bigint")
        return J !== null ? null : p(A, _, "" + N, $);
      if (typeof N == "object" && N !== null) {
        switch (N.$$typeof) {
          case tt:
            return N.key === J ? S(A, _, N, $) : null;
          case ot:
            return N.key === J ? M(A, _, N, $) : null;
          case ye:
            return N = Oa(N), z(A, _, N, $);
        }
        if (Z(N) || k(N))
          return J !== null ? null : C(A, _, N, $, null);
        if (typeof N.then == "function")
          return z(
            A,
            _,
            pu(N),
            $
          );
        if (N.$$typeof === Ge)
          return z(
            A,
            _,
            fu(A, N),
            $
          );
        gu(A, N);
      }
      return null;
    }
    function R(A, _, N, $, J) {
      if (typeof $ == "string" && $ !== "" || typeof $ == "number" || typeof $ == "bigint")
        return A = A.get(N) || null, p(_, A, "" + $, J);
      if (typeof $ == "object" && $ !== null) {
        switch ($.$$typeof) {
          case tt:
            return A = A.get(
              $.key === null ? N : $.key
            ) || null, S(_, A, $, J);
          case ot:
            return A = A.get(
              $.key === null ? N : $.key
            ) || null, M(_, A, $, J);
          case ye:
            return $ = Oa($), R(
              A,
              _,
              N,
              $,
              J
            );
        }
        if (Z($) || k($))
          return A = A.get(N) || null, C(_, A, $, J, null);
        if (typeof $.then == "function")
          return R(
            A,
            _,
            N,
            pu($),
            J
          );
        if ($.$$typeof === Ge)
          return R(
            A,
            _,
            N,
            fu(_, $),
            J
          );
        gu(_, $);
      }
      return null;
    }
    function K(A, _, N, $) {
      for (var J = null, Se = null, ae = _, oe = _ = 0, st = null; ae !== null && oe < N.length; oe++) {
        ae.index > oe ? (st = ae, ae = null) : st = ae.sibling;
        var xe = z(
          A,
          ae,
          N[oe],
          $
        );
        if (xe === null) {
          ae === null && (ae = st);
          break;
        }
        e && ae && xe.alternate === null && t(A, ae), _ = o(xe, _, oe), Se === null ? J = xe : Se.sibling = xe, Se = xe, ae = st;
      }
      if (oe === N.length)
        return a(A, ae), ge && fi(A, oe), J;
      if (ae === null) {
        for (; oe < N.length; oe++)
          ae = L(A, N[oe], $), ae !== null && (_ = o(
            ae,
            _,
            oe
          ), Se === null ? J = ae : Se.sibling = ae, Se = ae);
        return ge && fi(A, oe), J;
      }
      for (ae = r(ae); oe < N.length; oe++)
        st = R(
          ae,
          A,
          oe,
          N[oe],
          $
        ), st !== null && (e && (xe = st.alternate, xe !== null && ae.delete(xe.key === null ? oe : xe.key)), _ = o(
          st,
          _,
          oe
        ), Se === null ? J = st : Se.sibling = st, Se = st);
      return e && ae.forEach(function(Ji) {
        return t(A, Ji);
      }), ge && fi(A, oe), J;
    }
    function W(A, _, N, $) {
      if (N == null) throw Error(s(151));
      for (var J = null, Se = null, ae = _, oe = _ = 0, st = null, xe = N.next(); ae !== null && !xe.done; oe++, xe = N.next()) {
        ae.index > oe ? (st = ae, ae = null) : st = ae.sibling;
        var Ji = z(A, ae, xe.value, $);
        if (Ji === null) {
          ae === null && (ae = st);
          break;
        }
        e && ae && Ji.alternate === null && t(A, ae), _ = o(Ji, _, oe), Se === null ? J = Ji : Se.sibling = Ji, Se = Ji, ae = st;
      }
      if (xe.done)
        return a(A, ae), ge && fi(A, oe), J;
      if (ae === null) {
        for (; !xe.done; oe++, xe = N.next())
          xe = L(A, xe.value, $), xe !== null && (_ = o(xe, _, oe), Se === null ? J = xe : Se.sibling = xe, Se = xe);
        return ge && fi(A, oe), J;
      }
      for (ae = r(ae); !xe.done; oe++, xe = N.next())
        xe = R(ae, A, oe, xe.value, $), xe !== null && (e && (st = xe.alternate, st !== null && ae.delete(
          st.key === null ? oe : st.key
        )), _ = o(xe, _, oe), Se === null ? J = xe : Se.sibling = xe, Se = xe);
      return e && ae.forEach(function(I2) {
        return t(A, I2);
      }), ge && fi(A, oe), J;
    }
    function me(A, _, N, $) {
      if (typeof N == "object" && N !== null && N.type === nt && N.key === null && N.props.ref === void 0 && (N = N.props.children), typeof N == "object" && N !== null) {
        switch (N.$$typeof) {
          case tt:
            e: {
              for (var J = N.key; _ !== null; ) {
                if (_.key === J) {
                  if (J = N.type, J === nt) {
                    if (_.tag === 7) {
                      a(
                        A,
                        _.sibling
                      ), $ = u(
                        _,
                        N.props.children
                      ), Di($, N), $.return = A, A = $;
                      break e;
                    }
                  } else if (_.elementType === J || typeof J == "object" && J !== null && J.$$typeof === ye && Oa(J) === _.type) {
                    a(
                      A,
                      _.sibling
                    ), $ = u(_, N.props), Di($, N), $.return = A, A = $;
                    break e;
                  }
                  a(A, _);
                  break;
                } else t(A, _);
                _ = _.sibling;
              }
              N.type === nt ? ($ = xa(
                N.props.children,
                A.mode,
                $,
                N.key
              ), Di($, N), $.return = A, A = $) : ($ = ru(
                N.type,
                N.key,
                N.props,
                null,
                A.mode,
                $
              ), Di($, N), $.return = A, A = $);
            }
            return h(A);
          case ot:
            e: {
              for (J = N.key; _ !== null; ) {
                if (_.key === J)
                  if (_.tag === 4 && _.stateNode.containerInfo === N.containerInfo && _.stateNode.implementation === N.implementation) {
                    a(
                      A,
                      _.sibling
                    ), $ = u(_, N.children || []), $.return = A, A = $;
                    break e;
                  } else {
                    a(A, _);
                    break;
                  }
                else t(A, _);
                _ = _.sibling;
              }
              $ = Uc(N, A.mode, $), $.return = A, A = $;
            }
            return h(A);
          case ye:
            return N = Oa(N), me(
              A,
              _,
              N,
              $
            );
        }
        if (Z(N))
          return K(
            A,
            _,
            N,
            $
          );
        if (k(N)) {
          if (J = k(N), typeof J != "function") throw Error(s(150));
          return N = J.call(N), W(
            A,
            _,
            N,
            $
          );
        }
        if (typeof N.then == "function")
          return me(
            A,
            _,
            pu(N),
            $
          );
        if (N.$$typeof === Ge)
          return me(
            A,
            _,
            fu(A, N),
            $
          );
        gu(A, N);
      }
      return typeof N == "string" && N !== "" || typeof N == "number" || typeof N == "bigint" ? (N = "" + N, _ !== null && _.tag === 6 ? (a(A, _.sibling), $ = u(_, N), $.return = A, A = $) : (a(A, _), $ = Dc(N, A.mode, $), $.return = A, A = $), h(A)) : a(A, _);
    }
    return function(A, _, N, $) {
      try {
        Nl = 0;
        var J = me(
          A,
          _,
          N,
          $
        );
        return br = null, J;
      } catch (ae) {
        if (ae === vr || ae === hu) throw ae;
        var Se = Ht(29, ae, null, A.mode);
        return Se.lanes = $, Se.return = A, Se;
      } finally {
      }
    };
  }
  var Ca = Lp(!0), kp = Lp(!1), Ui = !1;
  function Yc(e) {
    e.updateQueue = {
      baseState: e.memoizedState,
      firstBaseUpdate: null,
      lastBaseUpdate: null,
      shared: { pending: null, lanes: 0, hiddenCallbacks: null },
      callbacks: null
    };
  }
  function Fc(e, t) {
    e = e.updateQueue, t.updateQueue === e && (t.updateQueue = {
      baseState: e.baseState,
      firstBaseUpdate: e.firstBaseUpdate,
      lastBaseUpdate: e.lastBaseUpdate,
      shared: e.shared,
      callbacks: null
    });
  }
  function $i(e) {
    return { lane: e, tag: 0, payload: null, callback: null, next: null };
  }
  function Li(e, t, a) {
    var r = e.updateQueue;
    if (r === null) return null;
    if (r = r.shared, (Ae & 2) !== 0) {
      var u = r.pending;
      return u === null ? t.next = t : (t.next = u.next, u.next = t), r.pending = t, t = au(e), wp(e, null, a), t;
    }
    return iu(e, r, t, a), au(e);
  }
  function Ol(e, t, a) {
    if (t = t.updateQueue, t !== null && (t = t.shared, (a & 4194048) !== 0)) {
      var r = t.lanes;
      r &= e.pendingLanes, a |= r, t.lanes = a, Em(e, a);
    }
  }
  function Xc(e, t) {
    var a = e.updateQueue, r = e.alternate;
    if (r !== null && (r = r.updateQueue, a === r)) {
      var u = null, o = null;
      if (a = a.firstBaseUpdate, a !== null) {
        do {
          var h = {
            lane: a.lane,
            tag: a.tag,
            payload: a.payload,
            callback: null,
            next: null
          };
          o === null ? u = o = h : o = o.next = h, a = a.next;
        } while (a !== null);
        o === null ? u = o = t : o = o.next = t;
      } else u = o = t;
      a = {
        baseState: r.baseState,
        firstBaseUpdate: u,
        lastBaseUpdate: o,
        shared: r.shared,
        callbacks: r.callbacks
      }, e.updateQueue = a;
      return;
    }
    e = a.lastBaseUpdate, e === null ? a.firstBaseUpdate = t : e.next = t, a.lastBaseUpdate = t;
  }
  var Ic = !1;
  function Rl() {
    if (Ic) {
      var e = yr;
      if (e !== null) throw e;
    }
  }
  function Cl(e, t, a, r) {
    Ic = !1;
    var u = e.updateQueue;
    Ui = !1;
    var o = u.firstBaseUpdate, h = u.lastBaseUpdate, p = u.shared.pending;
    if (p !== null) {
      u.shared.pending = null;
      var S = p, M = S.next;
      S.next = null, h === null ? o = M : h.next = M, h = S;
      var C = e.alternate;
      C !== null && (C = C.updateQueue, p = C.lastBaseUpdate, p !== h && (p === null ? C.firstBaseUpdate = M : p.next = M, C.lastBaseUpdate = S));
    }
    if (o !== null) {
      var L = u.baseState;
      h = 0, C = M = S = null, p = o;
      do {
        var z = p.lane & -536870913, R = z !== p.lane;
        if (R ? (we & z) === z : (r & z) === z) {
          z !== 0 && z === Ma && (Ic = !0), C !== null && (C = C.next = {
            lane: 0,
            tag: p.tag,
            payload: p.payload,
            callback: null,
            next: null
          });
          e: {
            var K = e, W = p;
            z = t;
            var me = a;
            switch (W.tag) {
              case 1:
                if (K = W.payload, typeof K == "function") {
                  L = K.call(me, L, z);
                  break e;
                }
                L = K;
                break e;
              case 3:
                K.flags = K.flags & -65537 | 128;
              case 0:
                if (K = W.payload, z = typeof K == "function" ? K.call(me, L, z) : K, z == null) break e;
                L = se({}, L, z);
                break e;
              case 2:
                Ui = !0;
            }
          }
          z = p.callback, z !== null && (e.flags |= 64, R && (e.flags |= 8192), R = u.callbacks, R === null ? u.callbacks = [z] : R.push(z));
        } else
          R = {
            lane: z,
            tag: p.tag,
            payload: p.payload,
            callback: p.callback,
            next: null
          }, C === null ? (M = C = R, S = L) : C = C.next = R, h |= z;
        if (p = p.next, p === null) {
          if (p = u.shared.pending, p === null)
            break;
          R = p, p = R.next, R.next = null, u.lastBaseUpdate = R, u.shared.pending = null;
        }
      } while (!0);
      C === null && (S = L), u.baseState = S, u.firstBaseUpdate = M, u.lastBaseUpdate = C, o === null && (u.shared.lanes = 0), ji |= h, e.lanes = h, e.memoizedState = L;
    }
  }
  function Gp(e, t) {
    if (typeof e != "function")
      throw Error(s(191, e));
    e.call(t);
  }
  function Vp(e, t) {
    var a = e.callbacks;
    if (a !== null)
      for (e.callbacks = null, e = 0; e < a.length; e++)
        Gp(a[e], t);
  }
  var ki = bt(null), yu = bt(0);
  function Bp(e, t) {
    e = vi, Oe(yu, e), Oe(ki, t), vi = e | t.baseLanes;
  }
  function Kc() {
    Oe(yu, vi), Oe(ki, ki.current);
  }
  function Qc() {
    vi = yu.current, Ye(ki), Ye(yu);
  }
  var _t = bt(null), Mt = null;
  function Gi(e) {
    var t = e.alternate;
    Oe(xt, xt.current & 1), Oe(_t, e), Mt === null && (t === null || ki.current !== null || t.memoizedState !== null) && (Mt = e);
  }
  function Zc(e) {
    Oe(xt, xt.current), Oe(_t, e), Mt === null && (Mt = e);
  }
  function qp(e) {
    e.tag === 22 ? (Oe(xt, xt.current), Oe(_t, e), Mt === null && (Mt = e)) : Vi();
  }
  function Vi() {
    Oe(xt, xt.current), Oe(_t, _t.current);
  }
  function an(e) {
    Ye(_t), Mt === e && (Mt = null), Ye(xt);
  }
  var xt = bt(0);
  function Dl(e, t) {
    Oe(_t, _t.current), Oe(xt, t);
  }
  function Pc(e) {
    Ye(xt), Ye(_t), Mt === e && (Mt = null);
  }
  function vu(e) {
    for (var t = e; t !== null; ) {
      if (t.tag === 13) {
        var a = t.memoizedState;
        if (a !== null && (a = a.dehydrated, a === null || wd(a) || Sd(a)))
          return t;
      } else if (t.tag === 19 && t.memoizedProps.revealOrder !== "independent") {
        if ((t.flags & 128) !== 0) return t;
      } else if (t.child !== null) {
        t.child.return = t, t = t.child;
        continue;
      }
      if (t === e) break;
      for (; t.sibling === null; ) {
        if (t.return === null || t.return === e) return null;
        t = t.return;
      }
      t.sibling.return = t.return, t = t.sibling;
    }
    return null;
  }
  var mi = 0, he = null, Le = null, rt = null, bu = !1, wr = !1, Da = !1, wu = 0, Ul = 0, Sr = null, m1 = 0;
  function Ke() {
    throw Error(s(321));
  }
  function Jc(e, t) {
    if (t === null) return !1;
    for (var a = 0; a < t.length && a < e.length; a++)
      if (!nn(e[a], t[a])) return !1;
    return !0;
  }
  function Wc(e, t, a, r, u, o) {
    return mi = o, he = t, t.memoizedState = null, t.updateQueue = null, t.lanes = 0, B.H = e === null || e.memoizedState === null ? Eg : Tg, Da = !1, o = a(r, u), Da = !1, wr && (o = jp(
      t,
      a,
      r,
      u
    )), Hp(e), o;
  }
  function Hp(e) {
    B.H = Au;
    var t = Le !== null && Le.next !== null;
    if (mi = 0, rt = Le = he = null, bu = !1, Ul = 0, Sr = null, t) throw Error(s(300));
    e === null || lt || (e = e.dependencies, e !== null && cu(e) && (lt = !0));
  }
  function jp(e, t, a, r) {
    he = e;
    var u = 0;
    do {
      if (wr && (Sr = null), Ul = 0, wr = !1, 25 <= u) throw Error(s(301));
      if (u += 1, rt = Le = null, e.updateQueue != null) {
        var o = e.updateQueue;
        o.lastEffect = null, o.events = null, o.stores = null, o.memoCache != null && (o.memoCache.index = 0);
      }
      B.H = _1, o = t(a, r);
    } while (wr);
    return o;
  }
  function p1() {
    var e = B.H, t = e.useState()[0];
    return t = typeof t.then == "function" ? $l(t) : t, e = e.useState()[0], (Le !== null ? Le.memoizedState : null) !== e && (he.flags |= 1024), t;
  }
  function ef() {
    var e = wu !== 0;
    return wu = 0, e;
  }
  function tf(e, t, a) {
    t.updateQueue = e.updateQueue, t.flags &= -2053, e.lanes &= ~a;
  }
  function nf(e) {
    if (bu) {
      for (e = e.memoizedState; e !== null; ) {
        var t = e.queue;
        t !== null && (t.pending = null), e = e.next;
      }
      bu = !1;
    }
    mi = 0, rt = Le = he = null, wr = !1, Ul = wu = 0, Sr = null;
  }
  function Dt() {
    var e = {
      memoizedState: null,
      baseState: null,
      baseQueue: null,
      queue: null,
      next: null
    };
    return rt === null ? he.memoizedState = rt = e : rt = rt.next = e, rt;
  }
  function We() {
    if (Le === null) {
      var e = he.alternate;
      e = e !== null ? e.memoizedState : null;
    } else e = Le.next;
    var t = rt === null ? he.memoizedState : rt.next;
    if (t !== null)
      rt = t, Le = e;
    else {
      if (e === null)
        throw he.alternate === null ? Error(s(467)) : Error(s(310));
      Le = e, e = {
        memoizedState: Le.memoizedState,
        baseState: Le.baseState,
        baseQueue: Le.baseQueue,
        queue: Le.queue,
        next: null
      }, rt === null ? he.memoizedState = rt = e : rt = rt.next = e;
    }
    return rt;
  }
  function Su() {
    return { lastEffect: null, events: null, stores: null, memoCache: null };
  }
  function $l(e) {
    var t = Ul;
    return Ul += 1, Sr === null && (Sr = []), e = Dp(Sr, e, t), t = he, (rt === null ? t.memoizedState : rt.next) === null && (t = t.alternate, B.H = t === null || t.memoizedState === null ? Eg : Tg), e;
  }
  function _u(e) {
    if (e !== null && typeof e == "object") {
      if (typeof e.then == "function") return $l(e);
      if (e.$$typeof === E) return;
      if (e.$$typeof === Ge) return St(e);
    }
    throw Error(s(438, String(e)));
  }
  function af(e) {
    var t = null, a = he.updateQueue;
    if (a !== null && (t = a.memoCache), t == null) {
      var r = he.alternate;
      r !== null && (r = r.updateQueue, r !== null && (r = r.memoCache, r != null && (t = {
        data: r.data.map(function(u) {
          return u.slice();
        }),
        index: 0
      })));
    }
    if (t == null && (t = { data: [], index: 0 }), a === null && (a = Su(), he.updateQueue = a), a.memoCache = t, a = t.data[t.index], a === void 0)
      for (a = t.data[t.index] = Array(e), r = 0; r < e; r++)
        a[r] = Ot;
    return t.index++, a;
  }
  function pi(e, t) {
    return typeof t == "function" ? t(e) : t;
  }
  function xu(e) {
    var t = We();
    return rf(t, Le, e);
  }
  function rf(e, t, a) {
    var r = e.queue;
    if (r === null) throw Error(s(311));
    r.lastRenderedReducer = a;
    var u = e.baseQueue, o = r.pending;
    if (o !== null) {
      if (u !== null) {
        var h = u.next;
        u.next = o.next, o.next = h;
      }
      t.baseQueue = u = o, r.pending = null;
    }
    if (o = e.baseState, u === null) e.memoizedState = o;
    else {
      t = u.next;
      var p = h = null, S = null, M = t, C = !1;
      do {
        var L = M.lane & -536870913;
        if (L !== M.lane ? (we & L) === L : (mi & L) === L) {
          var z = M.revertLane;
          if (z === 0)
            S !== null && (S = S.next = {
              lane: 0,
              revertLane: 0,
              gesture: null,
              action: M.action,
              hasEagerState: M.hasEagerState,
              eagerState: M.eagerState,
              next: null
            }), L === Ma && (C = !0);
          else if ((mi & z) === z) {
            M = M.next, z === Ma && (C = !0);
            continue;
          } else
            L = {
              lane: 0,
              revertLane: M.revertLane,
              gesture: null,
              action: M.action,
              hasEagerState: M.hasEagerState,
              eagerState: M.eagerState,
              next: null
            }, S === null ? (p = S = L, h = o) : S = S.next = L, he.lanes |= z, ji |= z;
          L = M.action, Da && a(o, L), o = M.hasEagerState ? M.eagerState : a(o, L);
        } else
          z = {
            lane: L,
            revertLane: M.revertLane,
            gesture: M.gesture,
            action: M.action,
            hasEagerState: M.hasEagerState,
            eagerState: M.eagerState,
            next: null
          }, S === null ? (p = S = z, h = o) : S = S.next = z, he.lanes |= L, ji |= L;
        M = M.next;
      } while (M !== null && M !== t);
      if (S === null ? h = o : S.next = p, !nn(o, e.memoizedState) && (lt = !0, C && (a = yr, a !== null)))
        throw a;
      e.memoizedState = o, e.baseState = h, e.baseQueue = S, r.lastRenderedState = o;
    }
    return u === null && (r.lanes = 0), [e.memoizedState, r.dispatch];
  }
  function lf(e) {
    var t = We(), a = t.queue;
    if (a === null) throw Error(s(311));
    a.lastRenderedReducer = e;
    var r = a.dispatch, u = a.pending, o = t.memoizedState;
    if (u !== null) {
      a.pending = null;
      var h = u = u.next;
      do
        o = e(o, h.action), h = h.next;
      while (h !== u);
      nn(o, t.memoizedState) || (lt = !0), t.memoizedState = o, t.baseQueue === null && (t.baseState = o), a.lastRenderedState = o;
    }
    return [o, r];
  }
  function Yp(e, t, a) {
    var r = he, u = We(), o = ge;
    if (o) {
      if (a === void 0) throw Error(s(407));
      a = a();
    } else a = t();
    var h = !nn(
      (Le || u).memoizedState,
      a
    );
    if (h && (u.memoizedState = a, lt = !0), u = u.queue, of(Ip.bind(null, r, u, e), [
      e
    ]), e = u.getSnapshot !== t || h || rt !== null && (rt.memoizedState.tag & 1) !== 0, _r(
      e ? 9 : 8,
      { destroy: void 0 },
      Xp.bind(null, r, u, a, t),
      null
    ), e) {
      if (r.flags |= 2048, Ve === null) throw Error(s(349));
      o || (mi & 127) !== 0 || Fp(r, t, a);
    }
    return a;
  }
  function Fp(e, t, a) {
    e.flags |= 16384, e = { getSnapshot: t, value: a }, t = he.updateQueue, t === null ? (t = Su(), he.updateQueue = t, t.stores = [e]) : (a = t.stores, a === null ? t.stores = [e] : a.push(e));
  }
  function Xp(e, t, a, r) {
    t.value = a, t.getSnapshot = r, Kp(t) && Qp(e);
  }
  function Ip(e, t, a) {
    return a(function() {
      Kp(t) && Qp(e);
    });
  }
  function Kp(e) {
    var t = e.getSnapshot;
    e = e.value;
    try {
      var a = t();
      return !nn(e, a);
    } catch {
      return !0;
    }
  }
  function Qp(e) {
    var t = _a(e, 2);
    t !== null && Xt(t, e, 2);
  }
  function sf(e) {
    var t = Dt();
    if (typeof e == "function") {
      var a = e;
      if (e = a(), Da) {
        zi(!0);
        try {
          a();
        } finally {
          zi(!1);
        }
      }
    }
    return t.memoizedState = t.baseState = e, t.queue = {
      pending: null,
      lanes: 0,
      dispatch: null,
      lastRenderedReducer: pi,
      lastRenderedState: e
    }, t;
  }
  function Zp(e, t, a, r) {
    return e.baseState = a, rf(
      e,
      Le,
      typeof r == "function" ? r : pi
    );
  }
  function g1(e, t, a, r, u) {
    if (zu(e)) throw Error(s(485));
    if (e = t.action, e !== null) {
      var o = {
        payload: u,
        action: e,
        next: null,
        isTransition: !0,
        status: "pending",
        value: null,
        reason: null,
        listeners: [],
        then: function(h) {
          o.listeners.push(h);
        }
      };
      B.T !== null ? a(!0) : o.isTransition = !1, r(o), a = t.pending, a === null ? (o.next = t.pending = o, Pp(t, o)) : (o.next = a.next, t.pending = a.next = o);
    }
  }
  function Pp(e, t) {
    var a = t.action, r = t.payload, u = e.state;
    if (t.isTransition) {
      var o = B.T, h = {};
      h.types = o !== null ? o.types : null, B.T = h;
      try {
        var p = a(u, r), S = B.S;
        S !== null && S(h, p), Jp(e, t, p);
      } catch (M) {
        uf(e, t, M);
      } finally {
        o !== null && h.types !== null && (o.types = h.types), B.T = o;
      }
    } else
      try {
        o = a(u, r), Jp(e, t, o);
      } catch (M) {
        uf(e, t, M);
      }
  }
  function Jp(e, t, a) {
    a !== null && typeof a == "object" && typeof a.then == "function" ? a.then(
      function(r) {
        Wp(e, t, r);
      },
      function(r) {
        return uf(e, t, r);
      }
    ) : Wp(e, t, a);
  }
  function Wp(e, t, a) {
    t.status = "fulfilled", t.value = a, eg(t), e.state = a, t = e.pending, t !== null && (a = t.next, a === t ? e.pending = null : (a = a.next, t.next = a, Pp(e, a)));
  }
  function uf(e, t, a) {
    var r = e.pending;
    if (e.pending = null, r !== null) {
      r = r.next;
      do
        t.status = "rejected", t.reason = a, eg(t), t = t.next;
      while (t !== r);
    }
    e.action = null;
  }
  function eg(e) {
    e = e.listeners;
    for (var t = 0; t < e.length; t++) (0, e[t])();
  }
  function tg(e, t) {
    return t;
  }
  function ng(e, t) {
    if (ge) {
      var a = Ve.formState;
      if (a !== null) {
        e: {
          var r = he;
          if (ge) {
            if (qe) {
              t: {
                for (var u = qe, o = vn; u.nodeType !== 8; ) {
                  if (!o) {
                    u = null;
                    break t;
                  }
                  if (u = wn(
                    u.nextSibling
                  ), u === null) {
                    u = null;
                    break t;
                  }
                }
                o = u.data, u = o === "F!" || o === "F" ? u : null;
              }
              if (u) {
                qe = wn(
                  u.nextSibling
                ), r = u.data === "F!";
                break e;
              }
            }
            Ri(r);
          }
          r = !1;
        }
        r && (t = a[0]);
      }
    }
    return a = Dt(), a.memoizedState = a.baseState = t, r = {
      pending: null,
      lanes: 0,
      dispatch: null,
      lastRenderedReducer: tg,
      lastRenderedState: t
    }, a.queue = r, a = Sg.bind(
      null,
      he,
      r
    ), r.dispatch = a, r = sf(!1), o = mf.bind(
      null,
      he,
      !1,
      r.queue
    ), r = Dt(), u = {
      state: t,
      dispatch: null,
      action: e,
      pending: null
    }, r.queue = u, a = g1.bind(
      null,
      he,
      u,
      o,
      a
    ), u.dispatch = a, r.memoizedState = e, [t, a, !1];
  }
  function ig(e) {
    var t = We();
    return ag(t, Le, e);
  }
  function ag(e, t, a) {
    if (t = rf(
      e,
      t,
      tg
    )[0], e = xu(pi)[0], typeof t == "object" && t !== null && typeof t.then == "function")
      try {
        var r = $l(t);
      } catch (h) {
        throw h === vr ? hu : h;
      }
    else r = t;
    t = We();
    var u = t.queue, o = u.dispatch;
    return a !== t.memoizedState && (he.flags |= 2048, _r(
      9,
      { destroy: void 0 },
      y1.bind(null, u, a),
      null
    )), [r, o, e];
  }
  function y1(e, t) {
    e.action = t;
  }
  function rg(e) {
    var t = We(), a = Le;
    if (a !== null)
      return ag(t, a, e);
    We(), t = t.memoizedState, a = We();
    var r = a.queue.dispatch;
    return a.memoizedState = e, [t, r, !1];
  }
  function _r(e, t, a, r) {
    return e = { tag: e, create: a, deps: r, inst: t, next: null }, t = he.updateQueue, t === null && (t = Su(), he.updateQueue = t), a = t.lastEffect, a === null ? t.lastEffect = e.next = e : (r = a.next, a.next = e, e.next = r, t.lastEffect = e), e;
  }
  function lg() {
    return We().memoizedState;
  }
  function Eu(e, t, a, r) {
    var u = Dt();
    he.flags |= e, u.memoizedState = _r(
      1 | t,
      { destroy: void 0 },
      a,
      r === void 0 ? null : r
    );
  }
  function Tu(e, t, a, r) {
    var u = We();
    r = r === void 0 ? null : r;
    var o = u.memoizedState.inst;
    Le !== null && r !== null && Jc(r, Le.memoizedState.deps) ? u.memoizedState = _r(t, o, a, r) : (he.flags |= e, u.memoizedState = _r(
      1 | t,
      o,
      a,
      r
    ));
  }
  function sg(e, t) {
    Eu(8390656, 8, e, t);
  }
  function of(e, t) {
    Tu(2048, 8, e, t);
  }
  function v1(e) {
    he.flags |= 4;
    var t = he.updateQueue;
    if (t === null)
      t = Su(), he.updateQueue = t, t.events = [e];
    else {
      var a = t.events;
      a === null ? t.events = [e] : a.push(e);
    }
  }
  function ug(e) {
    var t = We().memoizedState;
    return v1({ ref: t, nextImpl: e }), function() {
      if ((Ae & 2) !== 0) throw Error(s(440));
      return t.impl.apply(void 0, arguments);
    };
  }
  function og(e, t) {
    return Tu(4, 2, e, t);
  }
  function cg(e, t) {
    return Tu(4, 4, e, t);
  }
  function fg(e, t) {
    if (typeof t == "function") {
      e = e();
      var a = t(e);
      return function() {
        typeof a == "function" ? a() : t(null);
      };
    }
    if (t != null)
      return e = e(), t.current = e, function() {
        t.current = null;
      };
  }
  function dg(e, t, a) {
    a = a != null ? a.concat([e]) : null, Tu(4, 4, fg.bind(null, t, e), a);
  }
  function cf() {
  }
  function hg(e, t) {
    var a = We();
    t = t === void 0 ? null : t;
    var r = a.memoizedState;
    return t !== null && Jc(t, r[1]) ? r[0] : (a.memoizedState = [e, t], e);
  }
  function mg(e, t) {
    var a = We();
    t = t === void 0 ? null : t;
    var r = a.memoizedState;
    if (t !== null && Jc(t, r[1]))
      return r[0];
    if (r = e(), Da) {
      zi(!0);
      try {
        e();
      } finally {
        zi(!1);
      }
    }
    return a.memoizedState = [r, t], r;
  }
  function ff(e, t, a) {
    return a === void 0 || (mi & 1073741824) !== 0 && (we & 261930) === 0 ? e.memoizedState = t : (e.memoizedState = a, e = Ey(), he.lanes |= e, ji |= e, a);
  }
  function pg(e, t, a, r) {
    return nn(a, t) ? a : ki.current !== null ? (e = ff(e, a, r), nn(e, t) || (lt = !0), e) : (mi & 106) === 0 || (mi & 1073741824) !== 0 && (we & 261930) === 0 ? (lt = !0, e.memoizedState = a) : (e = Ey(), he.lanes |= e, ji |= e, t);
  }
  function gg(e, t, a, r, u) {
    var o = ee.p;
    ee.p = o !== 0 && 8 > o ? o : 8;
    var h = B.T, p = {};
    p.types = h !== null ? h.types : null, B.T = p, mf(e, !1, t, a);
    try {
      var S = u(), M = B.S;
      if (M !== null && M(p, S), S !== null && typeof S == "object" && typeof S.then == "function") {
        var C = h1(
          S,
          r
        );
        Ll(
          e,
          t,
          C,
          un(e)
        );
      } else
        Ll(
          e,
          t,
          r,
          un(e)
        );
    } catch (L) {
      Ll(
        e,
        t,
        { then: function() {
        }, status: "rejected", reason: L },
        un()
      );
    } finally {
      ee.p = o, h !== null && p.types !== null && (h.types = p.types), B.T = h;
    }
  }
  function b1() {
  }
  function df(e, t, a, r) {
    if (e.tag !== 5) throw Error(s(476));
    var u = yg(e).queue;
    gg(
      e,
      u,
      t,
      $e,
      a === null ? b1 : function() {
        return vg(e), a(r);
      }
    );
  }
  function yg(e) {
    var t = e.memoizedState;
    if (t !== null) return t;
    t = {
      memoizedState: $e,
      baseState: $e,
      baseQueue: null,
      queue: {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: pi,
        lastRenderedState: $e
      },
      next: null
    };
    var a = {};
    return t.next = {
      memoizedState: a,
      baseState: a,
      baseQueue: null,
      queue: {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: pi,
        lastRenderedState: a
      },
      next: null
    }, e.memoizedState = t, e = e.alternate, e !== null && (e.memoizedState = t), t;
  }
  function vg(e) {
    var t = yg(e);
    t.next === null && (t = e.alternate.memoizedState), Ll(
      e,
      t.next.queue,
      {},
      un()
    );
  }
  function hf() {
    return St(qr);
  }
  function bg() {
    return We().memoizedState;
  }
  function wg() {
    return We().memoizedState;
  }
  function w1(e) {
    for (var t = e.return; t !== null; ) {
      switch (t.tag) {
        case 24:
        case 3:
          var a = un();
          e = $i(a);
          var r = Li(t, e, a);
          r !== null && (Xt(r, t, a), Ol(r, t, a)), t = { cache: Bc() }, e.payload = t;
          return;
      }
      t = t.return;
    }
  }
  function S1(e, t, a) {
    var r = un();
    a = {
      lane: r,
      revertLane: 0,
      gesture: null,
      action: a,
      hasEagerState: !1,
      eagerState: null,
      next: null
    }, zu(e) ? _g(t, a) : (a = Rc(e, t, a, r), a !== null && (Xt(a, e, r), xg(a, t, r)));
  }
  function Sg(e, t, a) {
    var r = un();
    Ll(e, t, a, r);
  }
  function Ll(e, t, a, r) {
    var u = {
      lane: r,
      revertLane: 0,
      gesture: null,
      action: a,
      hasEagerState: !1,
      eagerState: null,
      next: null
    };
    if (zu(e)) _g(t, u);
    else {
      var o = e.alternate;
      if (e.lanes === 0 && (o === null || o.lanes === 0) && (o = t.lastRenderedReducer, o !== null))
        try {
          var h = t.lastRenderedState, p = o(h, a);
          if (u.hasEagerState = !0, u.eagerState = p, nn(p, h))
            return iu(e, t, u, 0), Ve === null && nu(), !1;
        } catch {
        } finally {
        }
      if (a = Rc(e, t, u, r), a !== null)
        return Xt(a, e, r), xg(a, t, r), !0;
    }
    return !1;
  }
  function mf(e, t, a, r) {
    if (r = {
      lane: 2,
      revertLane: ad(),
      gesture: null,
      action: r,
      hasEagerState: !1,
      eagerState: null,
      next: null
    }, zu(e)) {
      if (t) throw Error(s(479));
    } else
      t = Rc(
        e,
        a,
        r,
        2
      ), t !== null && Xt(t, e, 2);
  }
  function zu(e) {
    var t = e.alternate;
    return e === he || t !== null && t === he;
  }
  function _g(e, t) {
    wr = bu = !0;
    var a = e.pending;
    a === null ? t.next = t : (t.next = a.next, a.next = t), e.pending = t;
  }
  function xg(e, t, a) {
    if ((a & 4194048) !== 0) {
      var r = t.lanes;
      r &= e.pendingLanes, a |= r, t.lanes = a, Em(e, a);
    }
  }
  var Au = {
    readContext: St,
    use: _u,
    useCallback: Ke,
    useContext: Ke,
    useEffect: Ke,
    useImperativeHandle: Ke,
    useLayoutEffect: Ke,
    useInsertionEffect: Ke,
    useMemo: Ke,
    useReducer: Ke,
    useRef: Ke,
    useState: Ke,
    useDebugValue: Ke,
    useDeferredValue: Ke,
    useTransition: Ke,
    useSyncExternalStore: Ke,
    useId: Ke,
    useHostTransitionStatus: Ke,
    useFormState: Ke,
    useActionState: Ke,
    useOptimistic: Ke,
    useMemoCache: Ke,
    useCacheRefresh: Ke,
    useEffectEvent: Ke
  }, Eg = {
    readContext: St,
    use: _u,
    useCallback: function(e, t) {
      return Dt().memoizedState = [
        e,
        t === void 0 ? null : t
      ], e;
    },
    useContext: St,
    useEffect: sg,
    useImperativeHandle: function(e, t, a) {
      a = a != null ? a.concat([e]) : null, Eu(
        4194308,
        4,
        fg.bind(null, t, e),
        a
      );
    },
    useLayoutEffect: function(e, t) {
      return Eu(4194308, 4, e, t);
    },
    useInsertionEffect: function(e, t) {
      Eu(4, 2, e, t);
    },
    useMemo: function(e, t) {
      var a = Dt();
      t = t === void 0 ? null : t;
      var r = e();
      if (Da) {
        zi(!0);
        try {
          e();
        } finally {
          zi(!1);
        }
      }
      return a.memoizedState = [r, t], r;
    },
    useReducer: function(e, t, a) {
      var r = Dt();
      if (a !== void 0) {
        var u = a(t);
        if (Da) {
          zi(!0);
          try {
            a(t);
          } finally {
            zi(!1);
          }
        }
      } else u = t;
      return r.memoizedState = r.baseState = u, e = {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: e,
        lastRenderedState: u
      }, r.queue = e, e = e.dispatch = S1.bind(
        null,
        he,
        e
      ), [r.memoizedState, e];
    },
    useRef: function(e) {
      var t = Dt();
      return e = { current: e }, t.memoizedState = e;
    },
    useState: function(e) {
      e = sf(e);
      var t = e.queue, a = Sg.bind(null, he, t);
      return t.dispatch = a, [e.memoizedState, a];
    },
    useDebugValue: cf,
    useDeferredValue: function(e, t) {
      var a = Dt();
      return ff(a, e, t);
    },
    useTransition: function() {
      var e = sf(!1);
      return e = gg.bind(
        null,
        he,
        e.queue,
        !0,
        !1
      ), Dt().memoizedState = e, [!1, e];
    },
    useSyncExternalStore: function(e, t, a) {
      var r = he, u = Dt();
      if (ge) {
        if (a === void 0)
          throw Error(s(407));
        a = a();
      } else {
        if (a = t(), Ve === null)
          throw Error(s(349));
        (we & 127) !== 0 || Fp(r, t, a);
      }
      u.memoizedState = a;
      var o = { value: a, getSnapshot: t };
      return u.queue = o, sg(Ip.bind(null, r, o, e), [
        e
      ]), r.flags |= 2048, _r(
        9,
        { destroy: void 0 },
        Xp.bind(
          null,
          r,
          o,
          a,
          t
        ),
        null
      ), a;
    },
    useId: function() {
      var e = Dt(), t = Ve.identifierPrefix;
      if (ge) {
        var a = Yn, r = jn;
        a = (r & ~(1 << 32 - en(r) - 1)).toString(32) + a, t = "_" + t + "R_" + a, a = wu++, 0 < a && (t += "H" + a.toString(32)), t += "_";
      } else
        a = m1++, t = "_" + t + "r_" + a.toString(32) + "_";
      return e.memoizedState = t;
    },
    useHostTransitionStatus: hf,
    useFormState: ng,
    useActionState: ng,
    useOptimistic: function(e) {
      var t = Dt();
      t.memoizedState = t.baseState = e;
      var a = {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: null,
        lastRenderedState: null
      };
      return t.queue = a, t = mf.bind(
        null,
        he,
        !0,
        a
      ), a.dispatch = t, [e, t];
    },
    useMemoCache: af,
    useCacheRefresh: function() {
      return Dt().memoizedState = w1.bind(
        null,
        he
      );
    },
    useEffectEvent: function(e) {
      var t = Dt(), a = { impl: e };
      return t.memoizedState = a, function() {
        if ((Ae & 2) !== 0)
          throw Error(s(440));
        return a.impl.apply(void 0, arguments);
      };
    }
  }, Tg = {
    readContext: St,
    use: _u,
    useCallback: hg,
    useContext: St,
    useEffect: of,
    useImperativeHandle: dg,
    useInsertionEffect: og,
    useLayoutEffect: cg,
    useMemo: mg,
    useReducer: xu,
    useRef: lg,
    useState: function() {
      return xu(pi);
    },
    useDebugValue: cf,
    useDeferredValue: function(e, t) {
      var a = We();
      return pg(
        a,
        Le.memoizedState,
        e,
        t
      );
    },
    useTransition: function() {
      var e = xu(pi)[0], t = We().memoizedState;
      return [
        typeof e == "boolean" ? e : $l(e),
        t
      ];
    },
    useSyncExternalStore: Yp,
    useId: bg,
    useHostTransitionStatus: hf,
    useFormState: ig,
    useActionState: ig,
    useOptimistic: function(e, t) {
      var a = We();
      return Zp(a, Le, e, t);
    },
    useMemoCache: af,
    useCacheRefresh: wg,
    useEffectEvent: ug
  }, _1 = {
    readContext: St,
    use: _u,
    useCallback: hg,
    useContext: St,
    useEffect: of,
    useImperativeHandle: dg,
    useInsertionEffect: og,
    useLayoutEffect: cg,
    useMemo: mg,
    useReducer: lf,
    useRef: lg,
    useState: function() {
      return lf(pi);
    },
    useDebugValue: cf,
    useDeferredValue: function(e, t) {
      var a = We();
      return Le === null ? ff(a, e, t) : pg(
        a,
        Le.memoizedState,
        e,
        t
      );
    },
    useTransition: function() {
      var e = lf(pi)[0], t = We().memoizedState;
      return [
        typeof e == "boolean" ? e : $l(e),
        t
      ];
    },
    useSyncExternalStore: Yp,
    useId: bg,
    useHostTransitionStatus: hf,
    useFormState: rg,
    useActionState: rg,
    useOptimistic: function(e, t) {
      var a = We();
      return Le !== null ? Zp(a, Le, e, t) : (a.baseState = e, [e, a.queue.dispatch]);
    },
    useMemoCache: af,
    useCacheRefresh: wg,
    useEffectEvent: ug
  };
  function pf(e, t, a, r) {
    t = e.memoizedState, a = a(r, t), a = a == null ? t : se({}, t, a), e.memoizedState = a, e.lanes === 0 && (e.updateQueue.baseState = a);
  }
  var gf = {
    enqueueSetState: function(e, t, a) {
      e = e._reactInternals;
      var r = un(), u = $i(r);
      u.payload = t, a != null && (u.callback = a), t = Li(e, u, r), t !== null && (Xt(t, e, r), Ol(t, e, r));
    },
    enqueueReplaceState: function(e, t, a) {
      e = e._reactInternals;
      var r = un(), u = $i(r);
      u.tag = 1, u.payload = t, a != null && (u.callback = a), t = Li(e, u, r), t !== null && (Xt(t, e, r), Ol(t, e, r));
    },
    enqueueForceUpdate: function(e, t) {
      e = e._reactInternals;
      var a = un(), r = $i(a);
      r.tag = 2, t != null && (r.callback = t), t = Li(e, r, a), t !== null && (Xt(t, e, a), Ol(t, e, a));
    }
  };
  function zg(e, t, a, r, u, o, h) {
    return e = e.stateNode, typeof e.shouldComponentUpdate == "function" ? e.shouldComponentUpdate(r, o, h) : t.prototype && t.prototype.isPureReactComponent ? !_l(a, r) || !_l(u, o) : !0;
  }
  function Ag(e, t, a, r) {
    e = t.state, typeof t.componentWillReceiveProps == "function" && t.componentWillReceiveProps(a, r), typeof t.UNSAFE_componentWillReceiveProps == "function" && t.UNSAFE_componentWillReceiveProps(a, r), t.state !== e && gf.enqueueReplaceState(t, t.state, null);
  }
  function Ua(e, t) {
    var a = t;
    if ("ref" in t) {
      a = {};
      for (var r in t)
        r !== "ref" && (a[r] = t[r]);
    }
    if (e = e.defaultProps) {
      a === t && (a = se({}, a));
      for (var u in e)
        a[u] === void 0 && (a[u] = e[u]);
    }
    return a;
  }
  function Mg(e) {
    tu(e);
  }
  function Ng(e) {
    console.error(e);
  }
  function Og(e) {
    tu(e);
  }
  function Mu(e, t) {
    try {
      var a = e.onUncaughtError;
      a(t.value, { componentStack: t.stack });
    } catch (r) {
      setTimeout(function() {
        throw r;
      });
    }
  }
  function Rg(e, t, a) {
    try {
      var r = e.onCaughtError;
      r(a.value, {
        componentStack: a.stack,
        errorBoundary: t.tag === 1 ? t.stateNode : null
      });
    } catch (u) {
      setTimeout(function() {
        throw u;
      });
    }
  }
  function yf(e, t, a) {
    return a = $i(a), a.tag = 3, a.payload = { element: null }, a.callback = function() {
      Mu(e, t);
    }, a;
  }
  function Cg(e) {
    return e = $i(e), e.tag = 3, e;
  }
  function Dg(e, t, a, r) {
    var u = a.type.getDerivedStateFromError;
    if (typeof u == "function") {
      var o = r.value;
      e.payload = function() {
        return u(o);
      }, e.callback = function() {
        Rg(t, a, r);
      };
    }
    var h = a.stateNode;
    h !== null && typeof h.componentDidCatch == "function" && (e.callback = function() {
      Rg(t, a, r), typeof u != "function" && (Yi === null ? Yi = /* @__PURE__ */ new Set([this]) : Yi.add(this));
      var p = r.stack;
      this.componentDidCatch(r.value, {
        componentStack: p !== null ? p : ""
      });
    });
  }
  function x1(e, t, a, r, u) {
    if (a.flags |= 32768, r !== null && typeof r == "object" && typeof r.then == "function") {
      if (t = a.alternate, t !== null && za(
        t,
        a,
        u,
        !0
      ), a = _t.current, a !== null) {
        switch (a.tag) {
          case 31:
          case 13:
          case 19:
            return Mt === null ? Qu() : a.alternate === null && Qe === 0 && (Qe = 3), a.flags &= -257, a.flags |= 65536, a.lanes = u, r === mu ? a.flags |= 16384 : (t = a.updateQueue, t === null ? a.updateQueue = /* @__PURE__ */ new Set([r]) : t.add(r), td(e, r, u)), !1;
          case 22:
            return a.flags |= 65536, r === mu ? a.flags |= 16384 : (t = a.updateQueue, t === null ? (t = {
              transitions: null,
              markerInstances: null,
              retryQueue: /* @__PURE__ */ new Set([r])
            }, a.updateQueue = t) : (a = t.retryQueue, a === null ? t.retryQueue = /* @__PURE__ */ new Set([r]) : a.add(r)), td(e, r, u)), !1;
        }
        throw Error(s(435, a.tag));
      }
      return td(e, r, u), Qu(), !1;
    }
    if (ge)
      return t = _t.current, t !== null ? ((t.flags & 65536) === 0 && (t.flags |= 256), t.flags |= 65536, t.lanes = u, r !== Lc && (e = Error(s(422), { cause: r }), Tl(pn(e, a)))) : (r !== Lc && (t = Error(s(423), {
        cause: r
      }), Tl(
        pn(t, a)
      )), e = e.current.alternate, e.flags |= 65536, u &= -u, e.lanes |= u, r = pn(r, a), u = yf(
        e.stateNode,
        r,
        u
      ), Xc(e, u), Qe !== 4 && (Qe = 2)), !1;
    var o = Error(s(520), { cause: r });
    if (o = pn(o, a), Yl === null ? Yl = [o] : Yl.push(o), Qe !== 4 && (Qe = 2), t === null) return !0;
    r = pn(r, a), a = t;
    do {
      switch (a.tag) {
        case 3:
          return a.flags |= 65536, e = u & -u, a.lanes |= e, e = yf(a.stateNode, r, e), Xc(a, e), !1;
        case 1:
          if (t = a.type, o = a.stateNode, (a.flags & 128) === 0 && (typeof t.getDerivedStateFromError == "function" || o !== null && typeof o.componentDidCatch == "function" && (Yi === null || !Yi.has(o))))
            return a.flags |= 65536, u &= -u, a.lanes |= u, u = Cg(u), Dg(
              u,
              e,
              a,
              r
            ), Xc(a, u), !1;
          break;
        case 22:
          if (a.memoizedState !== null)
            return a.flags |= 65536, !1;
      }
      a = a.return;
    } while (a !== null);
    return !1;
  }
  var vf = Error(s(461)), lt = !1;
  function ct(e, t, a, r) {
    t.child = e === null ? kp(t, null, a, r) : Ca(
      t,
      e.child,
      a,
      r
    );
  }
  function Ug(e, t, a, r, u) {
    a = a.render;
    var o = t.ref;
    if ("ref" in r) {
      var h = {};
      for (var p in r)
        p !== "ref" && (h[p] = r[p]);
    } else h = r;
    return Aa(t), r = Wc(
      e,
      t,
      a,
      h,
      o,
      u
    ), p = ef(), e !== null && !lt ? (tf(e, t, u), gi(e, t, u)) : (ge && p && su(t), t.flags |= 1, ct(e, t, r, u), t.child);
  }
  function $g(e, t, a, r, u) {
    if (e === null) {
      var o = a.type;
      return typeof o == "function" && !Cc(o) && o.defaultProps === void 0 && a.compare === null ? (t.tag = 15, t.type = o, Lg(
        e,
        t,
        o,
        r,
        u
      )) : (e = ru(
        a.type,
        null,
        r,
        t,
        t.mode,
        u
      ), e.ref = t.ref, e.return = t, t.child = e);
    }
    if (o = e.child, !zf(e, u)) {
      var h = o.memoizedProps;
      if (a = a.compare, a = a !== null ? a : _l, a(h, r) && e.ref === t.ref)
        return gi(e, t, u);
    }
    return t.flags |= 1, e = ci(o, r), e.ref = t.ref, e.return = t, t.child = e;
  }
  function Lg(e, t, a, r, u) {
    if (e !== null) {
      var o = e.memoizedProps;
      if (_l(o, r) && e.ref === t.ref)
        if (lt = !1, t.pendingProps = r = o, zf(e, u))
          (e.flags & 131072) !== 0 && (lt = !0);
        else
          return t.lanes = e.lanes, gi(e, t, u);
    }
    return bf(
      e,
      t,
      a,
      r,
      u
    );
  }
  function kg(e, t, a, r) {
    var u = r.children, o = e !== null ? e.memoizedState : null;
    if (e === null && t.stateNode === null && (t.stateNode = {
      _visibility: 1,
      _pendingMarkers: null,
      _retryCache: null,
      _transitions: null
    }), r.mode === "hidden") {
      if ((t.flags & 128) !== 0) {
        if (o = o !== null ? o.baseLanes | a : a, e !== null) {
          for (r = t.child = e.child, u = 0; r !== null; )
            u = u | r.lanes | r.childLanes, r = r.sibling;
          r = u & ~o;
        } else r = 0, t.child = null;
        return Gg(
          e,
          t,
          o,
          a,
          r
        );
      }
      if ((a & 536870912) !== 0)
        t.memoizedState = { baseLanes: 0, cachePool: null }, e !== null && du(
          t,
          o !== null ? o.cachePool : null
        ), o !== null ? Bp(t, o) : Kc(), qp(t);
      else
        return r = t.lanes = 536870912, Gg(
          e,
          t,
          o !== null ? o.baseLanes | a : a,
          a,
          r
        );
    } else
      o !== null ? (du(t, o.cachePool), Bp(t, o), Vi(), t.memoizedState = null) : (e !== null && du(t, null), Kc(), Vi());
    return ct(e, t, u, a), t.child;
  }
  function kl(e, t) {
    return e !== null && e.tag === 22 || t.stateNode !== null || (t.stateNode = {
      _visibility: 1,
      _pendingMarkers: null,
      _retryCache: null,
      _transitions: null
    }), t.sibling;
  }
  function Gg(e, t, a, r, u) {
    var o = Hc();
    return o = o === null ? null : { parent: at._currentValue, pool: o }, t.memoizedState = {
      baseLanes: a,
      cachePool: o
    }, e !== null && du(t, null), Kc(), qp(t), e !== null && za(e, t, r, !0), t.childLanes = u, null;
  }
  function Nu(e, t) {
    return t = Ou(
      { mode: t.mode, children: t.children },
      e.mode
    ), t.ref = e.ref, e.child = t, t.return = e, t;
  }
  function Vg(e, t, a) {
    return Ca(t, e.child, null, a), e = Nu(t, t.pendingProps), e.flags |= 2, an(t), t.memoizedState = null, e;
  }
  function E1(e, t, a) {
    var r = t.pendingProps, u = (t.flags & 128) !== 0;
    if (t.flags &= -129, e === null) {
      if (ge) {
        if (r.mode === "hidden")
          return e = Nu(t, r), t.lanes = 536870912, e.memoizedState = { baseLanes: 0, cachePool: null }, kl(null, e);
        if (Zc(t), (e = qe) ? (e = fv(
          e,
          vn
        ), e = e !== null && e.data === "&" ? e : null, e !== null && (t.memoizedState = {
          dehydrated: e,
          treeContext: Ni !== null ? { id: jn, overflow: Yn } : null,
          retryLane: 536870912,
          hydrationErrors: null
        }, a = _p(e), a.return = t, t.child = a, dt = t, qe = null)) : e = null, e === null) throw Ri(t);
        return t.lanes = 536870912, null;
      }
      return Nu(t, r);
    }
    var o = e.memoizedState;
    if (o !== null) {
      var h = o.dehydrated;
      if (Zc(t), u)
        if (t.flags & 256)
          t.flags &= -257, t = Vg(
            e,
            t,
            a
          );
        else if (t.memoizedState !== null)
          t.child = e.child, t.flags |= 128, t = null;
        else throw Error(s(558));
      else if (lt || za(e, t, a, !1), u = (a & e.childLanes) !== 0, lt || u) {
        if (ki.current === null) {
          if (r = Ve, r !== null && (h = Tm(r, a), h !== 0 && h !== o.retryLane))
            throw o.retryLane = h, _a(e, h), Xt(r, e, h), vf;
          Qu();
        }
        t = Vg(
          e,
          t,
          a
        );
      } else
        e = o.treeContext, qe = wn(h.nextSibling), dt = t, ge = !0, Oi = null, vn = !1, e !== null && Tp(t, e), t = Nu(t, r), t.flags |= 134221824;
      return t;
    }
    return e = ci(e.child, {
      mode: r.mode,
      children: r.children
    }), e.ref = t.ref, t.child = e, e.return = t, e;
  }
  function xr(e, t) {
    var a = t.ref;
    if (a === null)
      e !== null && e.ref !== null && (t.flags |= 4194816);
    else {
      if (typeof a != "function" && typeof a != "object")
        throw Error(s(284));
      (e === null || e.ref !== a) && (t.flags |= 4194816);
    }
  }
  function bf(e, t, a, r, u) {
    return Aa(t), a = Wc(
      e,
      t,
      a,
      r,
      void 0,
      u
    ), r = ef(), e !== null && !lt ? (tf(e, t, u), gi(e, t, u)) : (ge && r && su(t), t.flags |= 1, ct(e, t, a, u), t.child);
  }
  function Bg(e, t, a, r, u, o) {
    return Aa(t), t.updateQueue = null, a = jp(
      t,
      r,
      a,
      u
    ), Hp(e), r = ef(), e !== null && !lt ? (tf(e, t, o), gi(e, t, o)) : (ge && r && su(t), t.flags |= 1, ct(e, t, a, o), t.child);
  }
  function qg(e, t, a, r, u) {
    if (Aa(t), t.stateNode === null) {
      var o = hr, h = a.contextType;
      typeof h == "object" && h !== null && (o = St(h)), o = new a(r, o), t.memoizedState = o.state !== null && o.state !== void 0 ? o.state : null, o.updater = gf, t.stateNode = o, o._reactInternals = t, o = t.stateNode, o.props = r, o.state = t.memoizedState, o.refs = {}, Yc(t), h = a.contextType, o.context = typeof h == "object" && h !== null ? St(h) : hr, o.state = t.memoizedState, h = a.getDerivedStateFromProps, typeof h == "function" && (pf(
        t,
        a,
        h,
        r
      ), o.state = t.memoizedState), typeof a.getDerivedStateFromProps == "function" || typeof o.getSnapshotBeforeUpdate == "function" || typeof o.UNSAFE_componentWillMount != "function" && typeof o.componentWillMount != "function" || (h = o.state, typeof o.componentWillMount == "function" && o.componentWillMount(), typeof o.UNSAFE_componentWillMount == "function" && o.UNSAFE_componentWillMount(), h !== o.state && gf.enqueueReplaceState(o, o.state, null), Cl(t, r, o, u), Rl(), o.state = t.memoizedState), typeof o.componentDidMount == "function" && (t.flags |= 4194308), r = !0;
    } else if (e === null) {
      o = t.stateNode;
      var p = t.memoizedProps, S = Ua(a, p);
      o.props = S;
      var M = o.context, C = a.contextType;
      h = hr, typeof C == "object" && C !== null && (h = St(C));
      var L = a.getDerivedStateFromProps;
      C = typeof L == "function" || typeof o.getSnapshotBeforeUpdate == "function", p = t.pendingProps !== p, C || typeof o.UNSAFE_componentWillReceiveProps != "function" && typeof o.componentWillReceiveProps != "function" || (p || M !== h) && Ag(
        t,
        o,
        r,
        h
      ), Ui = !1;
      var z = t.memoizedState;
      o.state = z, Cl(t, r, o, u), Rl(), M = t.memoizedState, p || z !== M || Ui ? (typeof L == "function" && (pf(
        t,
        a,
        L,
        r
      ), M = t.memoizedState), (S = Ui || zg(
        t,
        a,
        S,
        r,
        z,
        M,
        h
      )) ? (C || typeof o.UNSAFE_componentWillMount != "function" && typeof o.componentWillMount != "function" || (typeof o.componentWillMount == "function" && o.componentWillMount(), typeof o.UNSAFE_componentWillMount == "function" && o.UNSAFE_componentWillMount()), typeof o.componentDidMount == "function" && (t.flags |= 4194308)) : (typeof o.componentDidMount == "function" && (t.flags |= 4194308), t.memoizedProps = r, t.memoizedState = M), o.props = r, o.state = M, o.context = h, r = S) : (typeof o.componentDidMount == "function" && (t.flags |= 4194308), r = !1);
    } else {
      o = t.stateNode, Fc(e, t), h = t.memoizedProps, C = Ua(a, h), o.props = C, L = t.pendingProps, z = o.context, M = a.contextType, S = hr, typeof M == "object" && M !== null && (S = St(M)), p = a.getDerivedStateFromProps, (M = typeof p == "function" || typeof o.getSnapshotBeforeUpdate == "function") || typeof o.UNSAFE_componentWillReceiveProps != "function" && typeof o.componentWillReceiveProps != "function" || (h !== L || z !== S) && Ag(
        t,
        o,
        r,
        S
      ), Ui = !1, z = t.memoizedState, o.state = z, Cl(t, r, o, u), Rl();
      var R = t.memoizedState;
      h !== L || z !== R || Ui || e !== null && e.dependencies !== null && cu(e.dependencies) ? (typeof p == "function" && (pf(
        t,
        a,
        p,
        r
      ), R = t.memoizedState), (C = Ui || zg(
        t,
        a,
        C,
        r,
        z,
        R,
        S
      ) || e !== null && e.dependencies !== null && cu(e.dependencies)) ? (M || typeof o.UNSAFE_componentWillUpdate != "function" && typeof o.componentWillUpdate != "function" || (typeof o.componentWillUpdate == "function" && o.componentWillUpdate(r, R, S), typeof o.UNSAFE_componentWillUpdate == "function" && o.UNSAFE_componentWillUpdate(
        r,
        R,
        S
      )), typeof o.componentDidUpdate == "function" && (t.flags |= 4), typeof o.getSnapshotBeforeUpdate == "function" && (t.flags |= 1024)) : (typeof o.componentDidUpdate != "function" || h === e.memoizedProps && z === e.memoizedState || (t.flags |= 4), typeof o.getSnapshotBeforeUpdate != "function" || h === e.memoizedProps && z === e.memoizedState || (t.flags |= 1024), t.memoizedProps = r, t.memoizedState = R), o.props = r, o.state = R, o.context = S, r = C) : (typeof o.componentDidUpdate != "function" || h === e.memoizedProps && z === e.memoizedState || (t.flags |= 4), typeof o.getSnapshotBeforeUpdate != "function" || h === e.memoizedProps && z === e.memoizedState || (t.flags |= 1024), r = !1);
    }
    return o = r, xr(e, t), r = (t.flags & 128) !== 0, o || r ? (o = t.stateNode, a = r && typeof a.getDerivedStateFromError != "function" ? null : o.render(), t.flags |= 1, e !== null && r ? (t.child = Ca(
      t,
      e.child,
      null,
      u
    ), t.child = Ca(
      t,
      null,
      a,
      u
    )) : ct(e, t, a, u), t.memoizedState = o.state, e = t.child) : e = gi(
      e,
      t,
      u
    ), e;
  }
  function Hg(e, t, a, r) {
    return Ea(), t.flags |= 256, ct(e, t, a, r), t.child;
  }
  var wf = {
    dehydrated: null,
    treeContext: null,
    retryLane: 0,
    hydrationErrors: null
  };
  function Sf(e) {
    return { baseLanes: e, cachePool: Rp() };
  }
  function _f(e, t, a) {
    return e = e !== null ? e.childLanes & ~a : 0, t && (e |= sn), e;
  }
  function jg(e, t, a) {
    var r = t.pendingProps, u = !1, o = (t.flags & 128) !== 0, h;
    if ((h = o) || (h = e !== null && e.memoizedState === null ? !1 : (xt.current & 2) !== 0), h && (u = !0, t.flags &= -129), h = (t.flags & 32) !== 0, t.flags &= -33, e === null) {
      if (ge) {
        if (u ? Gi(t) : Vi(), (e = qe) ? (e = fv(
          e,
          vn
        ), e = e !== null && e.data !== "&" ? e : null, e !== null && (t.memoizedState = {
          dehydrated: e,
          treeContext: Ni !== null ? { id: jn, overflow: Yn } : null,
          retryLane: 536870912,
          hydrationErrors: null
        }, a = _p(e), a.return = t, t.child = a, dt = t, qe = null)) : e = null, e === null) throw Ri(t);
        return Sd(e) ? t.lanes = 32 : t.lanes = 536870912, null;
      }
      return o = r.children, r = r.fallback, u ? (Vi(), u = t.mode, o = Ou(
        { mode: "hidden", children: o },
        u
      ), r = xa(
        r,
        u,
        a,
        null
      ), o.return = t, r.return = t, o.sibling = r, t.child = o, r = t.child, r.memoizedState = Sf(a), r.childLanes = _f(
        e,
        h,
        a
      ), t.memoizedState = wf, kl(null, r)) : (Gi(t), xf(t, o));
    }
    var p = e.memoizedState;
    if (p !== null) {
      var S = p.dehydrated;
      if (S !== null)
        return T1(
          e,
          t,
          o,
          h,
          r,
          S,
          p,
          a
        );
    }
    return u ? (Vi(), u = r.fallback, o = t.mode, p = e.child, S = p.sibling, r = ci(p, {
      mode: "hidden",
      children: r.children
    }), r.subtreeFlags = p.subtreeFlags & 1206910976, S !== null ? u = ci(S, u) : (u = xa(
      u,
      o,
      a,
      null
    ), u.flags |= 2), u.return = t, r.return = t, r.sibling = u, t.child = r, kl(null, r), r = t.child, u = e.child.memoizedState, u === null ? u = Sf(a) : (o = u.cachePool, o !== null ? (p = at._currentValue, o = o.parent !== p ? { parent: p, pool: p } : o) : o = Rp(), u = {
      baseLanes: u.baseLanes | a,
      cachePool: o
    }), r.memoizedState = u, r.childLanes = _f(
      e,
      h,
      a
    ), t.memoizedState = wf, kl(e.child, r)) : (Gi(t), a = e.child, e = a.sibling, a = ci(a, {
      mode: "visible",
      children: r.children
    }), a.return = t, a.sibling = null, e !== null && (h = t.deletions, h === null ? (t.deletions = [e], t.flags |= 16) : h.push(e)), t.child = a, t.memoizedState = null, a);
  }
  function xf(e, t) {
    return t = Ou(
      { mode: "visible", children: t },
      e.mode
    ), t.return = e, e.child = t;
  }
  function Ou(e, t) {
    return e = Ht(22, e, null, t), e.lanes = 0, e;
  }
  function Ru(e, t, a) {
    return Ca(t, e.child, null, a), e = xf(
      t,
      t.pendingProps.children
    ), e.flags |= 2, t.memoizedState = null, e;
  }
  function T1(e, t, a, r, u, o, h, p) {
    if (a)
      return t.flags & 256 ? (Gi(t), t.flags &= -257, Ru(
        e,
        t,
        p
      )) : t.memoizedState !== null ? (Vi(), t.child = e.child, t.flags |= 128, null) : (Vi(), o = u.fallback, h = t.mode, u = Ou(
        { mode: "visible", children: u.children },
        h
      ), o = xa(
        o,
        h,
        p,
        null
      ), o.flags |= 2, u.return = t, o.return = t, u.sibling = o, t.child = u, Ca(t, e.child, null, p), u = t.child, u.memoizedState = Sf(p), u.childLanes = _f(
        e,
        r,
        p
      ), t.memoizedState = wf, kl(null, u));
    if (Gi(t), Sd(o)) {
      if (r = o.nextSibling && o.nextSibling.dataset, r) var S = r.dgst;
      return r = S, r !== "" && (u = Error(s(419)), u.stack = "", u.digest = r, Tl({ value: u, source: null, stack: null })), Ru(
        e,
        t,
        p
      );
    }
    if (lt || za(e, t, p, !1), r = (p & e.childLanes) !== 0, lt || r) {
      if (ki.current !== null)
        return Ru(
          e,
          t,
          p
        );
      if (r = Ve, r !== null && (u = Tm(
        r,
        p
      ), u !== 0 && u !== h.retryLane))
        throw h.retryLane = u, _a(e, u), Xt(r, e, u), vf;
      return wd(o) || Qu(), Ru(
        e,
        t,
        p
      );
    }
    return wd(o) ? (t.flags |= 192, t.child = e.child, null) : (e = h.treeContext, qe = wn(o.nextSibling), dt = t, ge = !0, Oi = null, vn = !1, e !== null && Tp(t, e), t = xf(
      t,
      u.children
    ), t.flags |= 134221824, t);
  }
  function Yg(e, t, a) {
    e.lanes |= t;
    var r = e.alternate;
    r !== null && (r.lanes |= t), ou(e.return, t, a);
  }
  function Fg(e) {
    for (var t = null; e !== null; ) {
      var a = e.alternate;
      a !== null && vu(a) === null && (t = e), e = e.sibling;
    }
    return t;
  }
  function Cu(e, t, a, r, u, o) {
    var h = e.memoizedState;
    h === null ? e.memoizedState = {
      isBackwards: t,
      rendering: null,
      renderingStartTime: 0,
      last: r,
      tail: a,
      tailMode: u,
      treeForkCount: o
    } : (h.isBackwards = t, h.rendering = null, h.renderingStartTime = 0, h.last = r, h.tail = a, h.tailMode = u, h.treeForkCount = o);
  }
  function Ef(e) {
    var t = e.child;
    for (e.child = null; t !== null; ) {
      var a = t.sibling;
      t.sibling = e.child, e.child = t, t = a;
    }
  }
  function Tf(e, t, a) {
    var r = t.pendingProps, u = r.revealOrder, o = r.tail;
    r = r.children;
    var h = xt.current;
    if (t.flags & 128)
      return Dl(t, h), null;
    var p = (h & 2) !== 0;
    if (p ? (h = h & 1 | 2, t.flags |= 128) : h &= 1, Dl(t, h), u === "backwards" && e !== null ? (Ef(e), ct(e, t, r, a), Ef(e)) : ct(e, t, r, a), r = ge ? El : 0, !p && e !== null && (e.flags & 128) !== 0)
      e: for (e = t.child; e !== null; ) {
        if (e.tag === 13)
          e.memoizedState !== null && Yg(e, a, t);
        else if (e.tag === 19)
          Yg(e, a, t);
        else if (e.child !== null) {
          e.child.return = e, e = e.child;
          continue;
        }
        if (e === t) break e;
        for (; e.sibling === null; ) {
          if (e.return === null || e.return === t)
            break e;
          e = e.return;
        }
        e.sibling.return = e.return, e = e.sibling;
      }
    switch (u) {
      case "backwards":
        a = Fg(t.child), a === null ? (u = t.child, t.child = null) : (u = a.sibling, a.sibling = null, Ef(t)), Cu(
          t,
          !0,
          u,
          null,
          o,
          r
        );
        break;
      case "unstable_legacy-backwards":
        for (a = null, u = t.child, t.child = null; u !== null; ) {
          if (e = u.alternate, e !== null && vu(e) === null) {
            t.child = u;
            break;
          }
          e = u.sibling, u.sibling = a, a = u, u = e;
        }
        Cu(
          t,
          !0,
          a,
          null,
          o,
          r
        );
        break;
      case "together":
        Cu(
          t,
          !1,
          null,
          null,
          void 0,
          r
        );
        break;
      case "independent":
        t.memoizedState = null;
        break;
      default:
        a = Fg(t.child), a === null ? (u = t.child, t.child = null) : (u = a.sibling, a.sibling = null), Cu(
          t,
          !1,
          u,
          a,
          o,
          r
        );
    }
    return t.child;
  }
  function Xg(e, t, a) {
    var r = t.pendingProps;
    return Ci(t, t.type, r.value), ct(e, t, r.children, a), t.child;
  }
  function gi(e, t, a) {
    if (e !== null && (t.dependencies = e.dependencies), ji |= t.lanes, (a & t.childLanes) === 0)
      if (e !== null) {
        if (za(
          e,
          t,
          a,
          !1
        ), (a & t.childLanes) === 0)
          return null;
      } else return null;
    if (e !== null && t.child !== e.child)
      throw Error(s(153));
    if (t.child !== null) {
      for (e = t.child, a = ci(e, e.pendingProps), t.child = a, a.return = t; e.sibling !== null; )
        e = e.sibling, a = a.sibling = ci(e, e.pendingProps), a.return = t;
      a.sibling = null;
    }
    return t.child;
  }
  function zf(e, t) {
    return (e.lanes & t) !== 0 ? !0 : (e = e.dependencies, !!(e !== null && cu(e)));
  }
  function z1(e, t, a) {
    switch (t.tag) {
      case 3:
        Rt(t, t.stateNode.containerInfo), Ci(t, at, e.memoizedState.cache), Ea();
        break;
      case 27:
      case 5:
        Jo(t);
        break;
      case 4:
        Rt(t, t.stateNode.containerInfo);
        break;
      case 10:
        Ci(
          t,
          t.type,
          t.memoizedProps.value
        );
        break;
      case 31:
        if (t.memoizedState !== null)
          return t.flags |= 128, Zc(t), null;
        break;
      case 13:
        var r = t.memoizedState;
        if (r !== null) {
          if (r.dehydrated !== null)
            return Gi(t), t.flags |= 128, null;
          r = za(
            e,
            t,
            a,
            !1
          );
          var u = t.child.childLanes;
          return r || (a & u) !== 0 ? jg(e, t, a) : (Gi(t), e = gi(
            e,
            t,
            a
          ), e !== null ? e.sibling : null);
        }
        Gi(t);
        break;
      case 19:
        if (t.flags & 128)
          return Tf(
            e,
            t,
            a
          );
        if (u = (e.flags & 128) !== 0, r = (a & t.childLanes) !== 0, r || (za(
          e,
          t,
          a,
          !1
        ), r = (a & t.childLanes) !== 0), u) {
          if (r)
            return Tf(
              e,
              t,
              a
            );
          t.flags |= 128;
        }
        if (u = t.memoizedState, u !== null && (u.rendering = null, u.tail = null, u.lastEffect = null), Dl(t, xt.current), r) break;
        return null;
      case 22:
        return t.lanes = 0, kg(
          e,
          t,
          a,
          t.pendingProps
        );
      case 24:
        Ci(t, at, e.memoizedState.cache);
    }
    return gi(e, t, a);
  }
  function Ig(e, t, a) {
    if (e !== null)
      if (e.memoizedProps !== t.pendingProps)
        lt = !0;
      else {
        if (!zf(e, a) && (t.flags & 128) === 0)
          return lt = !1, z1(
            e,
            t,
            a
          );
        lt = (e.flags & 131072) !== 0;
      }
    else
      lt = !1, ge && (t.flags & 1048576) !== 0 && Ep(t, El, t.index);
    switch (t.lanes = 0, t.tag) {
      case 16:
        e: {
          var r = t.pendingProps;
          if (e = Oa(t.elementType), t.type = e, typeof e == "function")
            Cc(e) ? (r = Ua(e, r), t.tag = 1, t = qg(
              null,
              t,
              e,
              r,
              a
            )) : (t.tag = 0, t = bf(
              null,
              t,
              e,
              r,
              a
            ));
          else {
            if (e != null) {
              var u = e.$$typeof;
              if (u === Q) {
                t.tag = 11, t = Ug(
                  null,
                  t,
                  e,
                  r,
                  a
                );
                break e;
              } else if (u === _e) {
                t.tag = 14, t = $g(
                  null,
                  t,
                  e,
                  r,
                  a
                );
                break e;
              } else if (u === Ge) {
                t.tag = 10, t.type = e, t = Xg(
                  null,
                  t,
                  a
                );
                break e;
              }
            }
            throw t = F(e) || e, Error(s(306, t, ""));
          }
        }
        return t;
      case 0:
        return bf(
          e,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 1:
        return r = t.type, u = Ua(
          r,
          t.pendingProps
        ), qg(
          e,
          t,
          r,
          u,
          a
        );
      case 3:
        e: {
          if (Rt(
            t,
            t.stateNode.containerInfo
          ), e === null) throw Error(s(387));
          r = t.pendingProps;
          var o = t.memoizedState;
          u = o.element, Fc(e, t), Cl(t, r, null, a);
          var h = t.memoizedState;
          if (r = h.cache, Ci(t, at, r), r !== o.cache && Vc(
            t,
            [at],
            a,
            !0
          ), Rl(), r = h.element, o.isDehydrated)
            if (o = {
              element: r,
              isDehydrated: !1,
              cache: h.cache
            }, t.updateQueue.baseState = o, t.memoizedState = o, t.flags & 256) {
              t = Hg(
                e,
                t,
                r,
                a
              );
              break e;
            } else if (r !== u) {
              u = pn(
                Error(s(424)),
                t
              ), Tl(u), t = Hg(
                e,
                t,
                r,
                a
              );
              break e;
            } else {
              switch (e = t.stateNode.containerInfo, e.nodeType) {
                case 9:
                  e = e.body;
                  break;
                default:
                  e = e.nodeName === "HTML" ? e.ownerDocument.body : e;
              }
              for (qe = wn(e.firstChild), dt = t, ge = !0, Oi = null, vn = !0, a = kp(
                t,
                null,
                r,
                a
              ), t.child = a; a; )
                a.flags = a.flags & -3 | 134221824, a = a.sibling;
            }
          else {
            if (Ea(), r === u) {
              t = gi(
                e,
                t,
                a
              );
              break e;
            }
            ct(e, t, r, a);
          }
          t = t.child;
        }
        return t;
      case 26:
        return xr(e, t), e === null ? (a = vv(
          t.type,
          null,
          t.pendingProps,
          null
        )) ? t.memoizedState = a : ge || (t.stateNode = Py(
          t.type,
          t.pendingProps,
          Be.current,
          t
        )) : t.memoizedState = vv(
          t.type,
          e.memoizedProps,
          t.pendingProps,
          e.memoizedState
        ), null;
      case 27:
        return Jo(t), e === null && ge && (r = t.stateNode = mv(
          t.type,
          t.pendingProps,
          Be.current
        ), dt = t, vn = !0, u = qe, Ii(t.type) ? (_d = u, qe = wn(r.firstChild)) : qe = u), ct(
          e,
          t,
          t.pendingProps.children,
          a
        ), xr(e, t), e === null && (t.flags |= 4194304), t.child;
      case 5:
        return e === null && ge && ((u = r = qe) && (r = w2(
          r,
          t.type,
          t.pendingProps,
          vn
        ), r !== null ? (t.stateNode = r, dt = t, qe = wn(r.firstChild), vn = !1, u = !0) : u = !1), u || Ri(t)), Jo(t), u = t.type, o = t.pendingProps, h = e !== null ? e.memoizedProps : null, r = o.children, hd(u, o) ? r = null : h !== null && hd(u, h) && (t.flags |= 32), t.memoizedState !== null && (u = Wc(
          e,
          t,
          p1,
          null,
          null,
          a
        ), qr._currentValue = u), xr(e, t), ct(e, t, r, a), t.child;
      case 6:
        return e === null && ge && ((e = a = qe) && (a = S2(
          a,
          t.pendingProps,
          vn
        ), a !== null ? (t.stateNode = a, dt = t, qe = null, e = !0) : e = !1), e || Ri(t)), null;
      case 13:
        return jg(e, t, a);
      case 4:
        return Rt(
          t,
          t.stateNode.containerInfo
        ), r = t.pendingProps, e === null ? t.child = Ca(
          t,
          null,
          r,
          a
        ) : ct(e, t, r, a), t.child;
      case 11:
        return Ug(
          e,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 7:
        return r = t.pendingProps, xr(e, t), ct(e, t, r, a), t.child;
      case 8:
        return ct(
          e,
          t,
          t.pendingProps.children,
          a
        ), t.child;
      case 12:
        return ct(
          e,
          t,
          t.pendingProps.children,
          a
        ), t.child;
      case 10:
        return Xg(e, t, a);
      case 9:
        return u = t.type._context, r = t.pendingProps.children, Aa(t), u = St(u), r = r(u), t.flags |= 1, ct(e, t, r, a), t.child;
      case 14:
        return $g(
          e,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 15:
        return Lg(
          e,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 19:
        return Tf(e, t, a);
      case 31:
        return E1(e, t, a);
      case 22:
        return kg(
          e,
          t,
          a,
          t.pendingProps
        );
      case 24:
        return Aa(t), r = St(at), e === null ? (u = Hc(), u === null && (u = Ve, o = Bc(), u.pooledCache = o, o.refCount++, o !== null && (u.pooledCacheLanes |= a), u = o), t.memoizedState = { parent: r, cache: u }, Yc(t), Ci(t, at, u)) : ((e.lanes & a) !== 0 && (Fc(e, t), Cl(t, null, null, a), Rl()), u = e.memoizedState, o = t.memoizedState, u.parent !== r ? (u = { parent: r, cache: r }, t.memoizedState = u, t.lanes === 0 && (t.memoizedState = t.updateQueue.baseState = u), Ci(t, at, r)) : (r = o.cache, Ci(t, at, r), r !== u.cache && Vc(
          t,
          [at],
          a,
          !0
        ))), ct(
          e,
          t,
          t.pendingProps.children,
          a
        ), t.child;
      case 30:
        return t.stateNode === null && (t.stateNode = {
          autoName: null,
          paired: null,
          clones: null,
          ref: null
        }), r = t.pendingProps, r.name != null && r.name !== "auto" ? t.flags |= e === null ? 18882560 : 18874368 : ge && su(t), e !== null && e.memoizedProps.name !== r.name ? t.flags |= 4194816 : xr(e, t), ct(e, t, r.children, a), t.child;
      case 29:
        throw t.pendingProps;
    }
    throw Error(s(156, t.tag));
  }
  function yi(e) {
    e.flags |= 4;
  }
  function Af(e, t, a, r, u) {
    var o;
    if ((o = (e.mode & 32) !== 0) && (o = a === null ? _v(t, r) : _v(t, r) && (r.src !== a.src || r.srcSet !== a.srcSet)), o) {
      if (e.flags |= 16777216, (u & 335544128) === u)
        if (e.stateNode.complete) e.flags |= 8192;
        else if (My()) e.flags |= 8192;
        else
          throw Ra = mu, jc;
    } else e.flags &= -16777217;
  }
  function Kg(e, t) {
    if (t.type !== "stylesheet" || (t.state.loading & 4) !== 0)
      e.flags &= -16777217;
    else if (e.flags |= 16777216, !xv(t))
      if (My()) e.flags |= 8192;
      else
        throw Ra = mu, jc;
  }
  function Du(e, t) {
    t !== null && (e.flags |= 4), e.flags & 16384 && (t = e.tag !== 22 ? _m() : 536870912, e.lanes |= t, Mr |= t);
  }
  function Gl(e, t) {
    if (!ge)
      switch (e.tailMode) {
        case "visible":
          break;
        case "collapsed":
          for (var a = e.tail, r = null; a !== null; )
            a.alternate !== null && (r = a), a = a.sibling;
          r === null ? t || e.tail === null ? e.tail = null : e.tail.sibling = null : r.sibling = null;
          break;
        default:
          for (t = e.tail, a = null; t !== null; )
            t.alternate !== null && (a = t), t = t.sibling;
          a === null ? e.tail = null : a.sibling = null;
      }
  }
  function He(e) {
    var t = e.alternate !== null && e.alternate.child === e.child, a = 0, r = 0;
    if (t)
      for (var u = e.child; u !== null; )
        a |= u.lanes | u.childLanes, r |= u.subtreeFlags & 1206910976, r |= u.flags & 1206910976, u.return = e, u = u.sibling;
    else
      for (u = e.child; u !== null; )
        a |= u.lanes | u.childLanes, r |= u.subtreeFlags, r |= u.flags, u.return = e, u = u.sibling;
    return e.subtreeFlags |= r, e.childLanes = a, t;
  }
  function A1(e, t, a) {
    var r = t.pendingProps;
    switch ($c(t), t.tag) {
      case 16:
      case 15:
      case 0:
      case 11:
      case 7:
      case 8:
      case 12:
      case 9:
      case 14:
        return He(t), null;
      case 1:
        return He(t), null;
      case 3:
        return a = t.stateNode, r = null, e !== null && (r = e.memoizedState.cache), t.memoizedState.cache !== r && (t.flags |= 2048), hi(at), er(), a.pendingContext && (a.context = a.pendingContext, a.pendingContext = null), (e === null || e.child === null) && (gr(t) ? yi(t) : e === null || e.memoizedState.isDehydrated && (t.flags & 256) === 0 || (t.flags |= 1024, kc())), He(t), null;
      case 26:
        var u = t.type, o = t.memoizedState;
        return e === null ? (yi(t), o !== null ? (He(t), Kg(t, o)) : (He(t), Af(
          t,
          u,
          null,
          r,
          a
        ))) : o ? o !== e.memoizedState ? (yi(t), He(t), Kg(t, o)) : (He(t), t.flags &= -16777217) : (e = e.memoizedProps, e !== r && yi(t), He(t), Af(
          t,
          u,
          e,
          r,
          a
        )), null;
      case 27:
        if (Gs(t), a = Be.current, u = t.type, e !== null && t.stateNode != null)
          e.memoizedProps !== r && yi(t);
        else {
          if (!r) {
            if (t.stateNode === null)
              throw Error(s(166));
            return He(t), t.subtreeFlags &= -33554433, null;
          }
          e = Pt.current, gr(t) ? zp(t) : (e = mv(u, r, a), t.stateNode = e, yi(t));
        }
        return He(t), t.subtreeFlags &= -33554433, null;
      case 5:
        if (Gs(t), u = t.type, e !== null && t.stateNode != null)
          e.memoizedProps !== r && yi(t);
        else {
          if (!r) {
            if (t.stateNode === null)
              throw Error(s(166));
            return He(t), t.subtreeFlags &= -33554433, null;
          }
          if (o = Pt.current, gr(t))
            zp(t);
          else {
            var h = Ql(
              Be.current
            );
            switch (o) {
              case 1:
                o = h.createElementNS(
                  "http://www.w3.org/2000/svg",
                  u
                );
                break;
              case 2:
                o = h.createElementNS(
                  "http://www.w3.org/1998/Math/MathML",
                  u
                );
                break;
              default:
                switch (u) {
                  case "svg":
                    o = h.createElementNS(
                      "http://www.w3.org/2000/svg",
                      u
                    );
                    break;
                  case "math":
                    o = h.createElementNS(
                      "http://www.w3.org/1998/Math/MathML",
                      u
                    );
                    break;
                  case "script":
                    o = h.createElement("div"), o.innerHTML = "<script><\/script>", o = o.removeChild(
                      o.firstChild
                    );
                    break;
                  case "select":
                    o = typeof r.is == "string" ? h.createElement("select", {
                      is: r.is
                    }) : h.createElement("select"), r.multiple ? o.multiple = !0 : r.size && (o.size = r.size);
                    break;
                  default:
                    o = typeof r.is == "string" ? h.createElement(u, { is: r.is }) : h.createElement(u);
                }
            }
            o[wt] = t, o[qt] = r;
            e: for (h = t.child; h !== null; ) {
              if (h.tag === 5 || h.tag === 6)
                o.appendChild(h.stateNode);
              else if (h.tag !== 4 && h.tag !== 27 && h.child !== null) {
                h.child.return = h, h = h.child;
                continue;
              }
              if (h === t) break e;
              for (; h.sibling === null; ) {
                if (h.return === null || h.return === t)
                  break e;
                h = h.return;
              }
              h.sibling.return = h.return, h = h.sibling;
            }
            t.stateNode = o;
            e: switch (Tt(o, u, r), u) {
              case "button":
              case "input":
              case "select":
              case "textarea":
                r = !!r.autoFocus;
                break e;
              case "img":
                r = !0;
                break e;
              default:
                r = !1;
            }
            r && yi(t);
          }
        }
        return He(t), t.subtreeFlags &= -33554433, Af(
          t,
          t.type,
          e === null ? null : e.memoizedProps,
          t.pendingProps,
          a
        ), null;
      case 6:
        if (e && t.stateNode != null)
          e.memoizedProps !== r && yi(t);
        else {
          if (typeof r != "string" && t.stateNode === null)
            throw Error(s(166));
          if (e = Be.current, gr(t)) {
            if (e = t.stateNode, a = t.memoizedProps, r = null, u = dt, u !== null)
              switch (u.tag) {
                case 27:
                case 5:
                  r = u.memoizedProps;
              }
            e[wt] = t, e = !!(e.nodeValue === a || r !== null && r.suppressHydrationWarning === !0 || Iy(e.nodeValue, a)), e || Ri(t, !0);
          } else
            e = Ql(e).createTextNode(
              r
            ), e[wt] = t, t.stateNode = e;
        }
        return He(t), null;
      case 31:
        if (a = t.memoizedState, e === null || e.memoizedState !== null) {
          if (r = gr(t), a !== null) {
            if (e === null) {
              if (!r) throw Error(s(318));
              if (e = t.memoizedState, e = e !== null ? e.dehydrated : null, !e) throw Error(s(557));
              e[wt] = t;
            } else
              Ea(), (t.flags & 128) === 0 && (t.memoizedState = null), t.flags |= 4;
            He(t), e = !1;
          } else
            a = kc(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = a), e = !0;
          if (!e)
            return t.flags & 256 ? (an(t), t) : (an(t), null);
          if ((t.flags & 128) !== 0)
            throw Error(s(558));
        }
        return He(t), null;
      case 13:
        if (r = t.memoizedState, e === null || e.memoizedState !== null && e.memoizedState.dehydrated !== null) {
          if (u = gr(t), r !== null && r.dehydrated !== null) {
            if (e === null) {
              if (!u) throw Error(s(318));
              if (u = t.memoizedState, u = u !== null ? u.dehydrated : null, !u) throw Error(s(317));
              u[wt] = t;
            } else
              Ea(), (t.flags & 128) === 0 && (t.memoizedState = null), t.flags |= 4;
            He(t), u = !1;
          } else
            u = kc(), e !== null && e.memoizedState !== null && (e.memoizedState.hydrationErrors = u), u = !0;
          if (!u)
            return t.flags & 256 ? (an(t), t) : (an(t), null);
        }
        return an(t), (t.flags & 128) !== 0 ? (t.lanes = a, t) : (a = r !== null, e = e !== null && e.memoizedState !== null, a && (r = t.child, u = null, r.alternate !== null && r.alternate.memoizedState !== null && r.alternate.memoizedState.cachePool !== null && (u = r.alternate.memoizedState.cachePool.pool), o = null, r.memoizedState !== null && r.memoizedState.cachePool !== null && (o = r.memoizedState.cachePool.pool), o !== u && (r.flags |= 2048)), a !== e && a && (t.child.flags |= 8192), Du(t, t.updateQueue), He(t), null);
      case 4:
        return er(), e === null && ud(t.stateNode.containerInfo), t.flags |= 67108864, He(t), null;
      case 10:
        return hi(t.type), He(t), null;
      case 19:
        if (Pc(t), r = t.memoizedState, r === null) return He(t), null;
        if (u = (t.flags & 128) !== 0, o = r.rendering, o === null)
          if (u) Gl(r, !1);
          else {
            if (Qe !== 0 || e !== null && (e.flags & 128) !== 0)
              for (e = t.child; e !== null; ) {
                if (o = vu(e), o !== null) {
                  for (t.flags |= 128, Gl(r, !1), e = o.updateQueue, t.updateQueue = e, Du(t, e), t.subtreeFlags = 0, e = a, a = t.child; a !== null; )
                    Sp(a, e), a = a.sibling;
                  return Dl(
                    t,
                    xt.current & 1 | 2
                  ), ge && fi(t, r.treeForkCount), t.child;
                }
                e = e.sibling;
              }
            r.tail !== null && Jt() > Fu && (t.flags |= 128, u = !0, Gl(r, !1), t.lanes = 4194304);
          }
        else {
          if (!u)
            if (e = vu(o), e !== null) {
              if (t.flags |= 128, u = !0, e = e.updateQueue, t.updateQueue = e, Du(t, e), Gl(r, !0), r.tail === null && r.tailMode !== "collapsed" && r.tailMode !== "visible" && !o.alternate && !ge)
                return He(t), null;
            } else
              2 * Jt() - r.renderingStartTime > Fu && a !== 536870912 && (t.flags |= 128, u = !0, Gl(r, !1), t.lanes = 4194304);
          r.isBackwards ? (o.sibling = t.child, t.child = o) : (e = r.last, e !== null ? e.sibling = o : t.child = o, r.last = o);
        }
        if (r.tail !== null) {
          e = r.tail;
          e: {
            for (a = e; a !== null; ) {
              if (a.alternate !== null) {
                a = !1;
                break e;
              }
              a = a.sibling;
            }
            a = !0;
          }
          return r.rendering = e, r.tail = e.sibling, r.renderingStartTime = Jt(), e.sibling = null, o = xt.current, o = u ? o & 1 | 2 : o & 1, r.tailMode === "visible" || r.tailMode === "collapsed" || !a || ge ? Dl(t, o) : (a = o, Oe(_t, t), Oe(xt, a), Mt === null && (Mt = t)), ge && fi(t, r.treeForkCount), e;
        }
        return He(t), null;
      case 22:
      case 23:
        return an(t), Qc(), r = t.memoizedState !== null, e !== null ? e.memoizedState !== null !== r && (t.flags |= 8192) : r && (t.flags |= 8192), r ? (a & 536870912) !== 0 && (t.flags & 128) === 0 && (He(t), t.subtreeFlags & 6 && (t.flags |= 8192)) : He(t), a = t.updateQueue, a !== null && Du(t, a.retryQueue), a = null, e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (a = e.memoizedState.cachePool.pool), r = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (r = t.memoizedState.cachePool.pool), r !== a && (t.flags |= 2048), e !== null && Ye(Na), null;
      case 24:
        return a = null, e !== null && (a = e.memoizedState.cache), t.memoizedState.cache !== a && (t.flags |= 2048), hi(at), He(t), null;
      case 25:
        return null;
      case 30:
        return t.flags |= 33554432, He(t), null;
    }
    throw Error(s(156, t.tag));
  }
  function M1(e, t) {
    switch ($c(t), t.tag) {
      case 1:
        return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
      case 3:
        return hi(at), er(), e = t.flags, (e & 65536) !== 0 && (e & 128) === 0 ? (t.flags = e & -65537 | 128, t) : null;
      case 26:
      case 27:
      case 5:
        return Gs(t), null;
      case 31:
        if (t.memoizedState !== null) {
          if (an(t), t.alternate === null)
            throw Error(s(340));
          Ea();
        }
        return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
      case 13:
        if (an(t), e = t.memoizedState, e !== null && e.dehydrated !== null) {
          if (t.alternate === null)
            throw Error(s(340));
          Ea();
        }
        return e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
      case 19:
        return Pc(t), e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, e = t.memoizedState, e !== null && (e.rendering = null, e.tail = null), t.flags |= 4, t) : null;
      case 4:
        return er(), null;
      case 10:
        return hi(t.type), null;
      case 22:
      case 23:
        return an(t), Qc(), e !== null && Ye(Na), e = t.flags, e & 65536 ? (t.flags = e & -65537 | 128, t) : null;
      case 24:
        return hi(at), null;
      case 25:
        return null;
      default:
        return null;
    }
  }
  function Qg(e, t) {
    switch ($c(t), t.tag) {
      case 3:
        hi(at), er();
        break;
      case 26:
      case 27:
      case 5:
        Gs(t);
        break;
      case 4:
        er();
        break;
      case 31:
        t.memoizedState !== null && an(t);
        break;
      case 13:
        an(t);
        break;
      case 19:
        Pc(t);
        break;
      case 10:
        hi(t.type);
        break;
      case 22:
      case 23:
        an(t), Qc(), e !== null && Ye(Na);
        break;
      case 24:
        hi(at);
    }
  }
  function Vl(e, t) {
    try {
      var a = t.updateQueue, r = a !== null ? a.lastEffect : null;
      if (r !== null) {
        var u = r.next;
        a = u;
        do {
          if ((a.tag & e) === e) {
            r = void 0;
            var o = a.create, h = a.inst;
            r = o(), h.destroy = r;
          }
          a = a.next;
        } while (a !== u);
      }
    } catch (p) {
      Ce(t, t.return, p);
    }
  }
  function Bi(e, t, a) {
    try {
      var r = t.updateQueue, u = r !== null ? r.lastEffect : null;
      if (u !== null) {
        var o = u.next;
        r = o;
        do {
          if ((r.tag & e) === e) {
            var h = r.inst, p = h.destroy;
            if (p !== void 0) {
              h.destroy = void 0, u = t;
              var S = a, M = p;
              try {
                M();
              } catch (C) {
                Ce(
                  u,
                  S,
                  C
                );
              }
            }
          }
          r = r.next;
        } while (r !== o);
      }
    } catch (C) {
      Ce(t, t.return, C);
    }
  }
  function Zg(e) {
    var t = e.updateQueue;
    if (t !== null) {
      var a = e.stateNode;
      try {
        Vp(t, a);
      } catch (r) {
        Ce(e, e.return, r);
      }
    }
  }
  function Pg(e, t, a) {
    a.props = Ua(
      e.type,
      e.memoizedProps
    ), a.state = e.memoizedState;
    try {
      a.componentWillUnmount();
    } catch (r) {
      Ce(e, t, r);
    }
  }
  function Fn(e, t) {
    try {
      var a = e.ref;
      if (a !== null) {
        switch (e.tag) {
          case 26:
          case 27:
          case 5:
            var r = e.stateNode;
            break;
          case 30:
            var u = e.stateNode, o = ui(e.memoizedProps, u);
            (u.ref === null || u.ref.name !== o) && (u.ref = av(o)), r = u.ref;
            break;
          case 7:
            if (e.stateNode === null) {
              var h = new on(e);
              y(
                e.child,
                !1,
                v2,
                h,
                void 0,
                void 0
              ), e.stateNode = h;
            }
            r = e.stateNode;
            break;
          default:
            r = e.stateNode;
        }
        typeof a == "function" ? e.refCleanup = a(r) : a.current = r;
      }
    } catch (p) {
      Ce(e, t, p);
    }
  }
  function Et(e, t) {
    var a = e.ref, r = e.refCleanup;
    if (a !== null)
      if (typeof r == "function")
        try {
          r();
        } catch (u) {
          Ce(e, t, u);
        } finally {
          e.refCleanup = null, e = e.alternate, e != null && (e.refCleanup = null);
        }
      else if (typeof a == "function")
        try {
          a(null);
        } catch (u) {
          Ce(e, t, u);
        }
      else a.current = null;
  }
  function Uu(e, t) {
    if ((e.tag === 5 || e.tag === 27 || e.tag === 6) && e.alternate === null && t !== null)
      for (var a = 0; a < t.length; a++)
        cv(
          e.stateNode,
          t[a]
        );
  }
  function Jg(e) {
    for (var t = e.return; t !== null && (Nf(t) && cv(e.stateNode, t.stateNode), !Mf(t)); )
      t = t.return;
  }
  function Bl(e) {
    for (var t = e.return; t !== null && (Nf(t) && b2(e.stateNode, t.stateNode), !Mf(t)); )
      t = t.return;
  }
  function Mf(e) {
    return e.tag === 5 || e.tag === 3 || e.tag === 27;
  }
  function Nf(e) {
    return e && e.tag === 7 && e.stateNode !== null;
  }
  function Of(e) {
    var t = e.type, a = e.memoizedProps, r = e.stateNode;
    try {
      e: switch (t) {
        case "button":
        case "input":
        case "select":
        case "textarea":
          a.autoFocus && r.focus();
          break e;
        case "img":
          a.src ? r.src = a.src : a.srcSet && (r.srcset = a.srcSet);
      }
    } catch (u) {
      Ce(e, e.return, u);
    }
  }
  function Rf(e, t, a) {
    try {
      var r = e.stateNode;
      e2(r, e.type, a, t), r[qt] = t;
    } catch (u) {
      Ce(e, e.return, u);
    }
  }
  function Wg(e) {
    return e.tag === 5 || e.tag === 3 || e.tag === 26 || e.tag === 27 && Ii(e.type) || e.tag === 4;
  }
  function Cf(e) {
    e: for (; ; ) {
      for (; e.sibling === null; ) {
        if (e.return === null || Wg(e.return)) return null;
        e = e.return;
      }
      for (e.sibling.return = e.return, e = e.sibling; e.tag !== 5 && e.tag !== 6 && e.tag !== 18; ) {
        if (e.tag === 27 && Ii(e.type) || e.flags & 2 || e.child === null || e.tag === 4) continue e;
        e.child.return = e, e = e.child;
      }
      if (!(e.flags & 2)) return e.stateNode;
    }
  }
  function Df(e, t, a, r) {
    var u = e.tag;
    if (u === 5 || u === 6)
      u = e.stateNode, t ? (a.nodeType === 9 ? a.body : a.nodeName === "HTML" ? a.ownerDocument.body : a).insertBefore(u, t) : (t = a.nodeType === 9 ? a.body : a.nodeName === "HTML" ? a.ownerDocument.body : a, t.appendChild(u), a = a._reactRootContainer, a != null || t.onclick !== null || (t.onclick = Hn)), Uu(e, r), ze = !0;
    else if (u !== 4 && (u === 27 && (Uu(e, r), r = null, Ii(e.type) && (a = e.stateNode, t = null)), e = e.child, e !== null))
      for (Df(
        e,
        t,
        a,
        r
      ), e = e.sibling; e !== null; )
        Df(
          e,
          t,
          a,
          r
        ), e = e.sibling;
  }
  function $u(e, t, a, r) {
    var u = e.tag;
    if (u === 5 || u === 6)
      u = e.stateNode, t ? a.insertBefore(u, t) : a.appendChild(u), Uu(e, r), ze = !0;
    else if (u !== 4 && (u === 27 && (Uu(e, r), r = null, Ii(e.type) && (a = e.stateNode)), e = e.child, e !== null))
      for ($u(
        e,
        t,
        a,
        r
      ), e = e.sibling; e !== null; )
        $u(
          e,
          t,
          a,
          r
        ), e = e.sibling;
  }
  function ey(e) {
    var t = e.stateNode, a = e.memoizedProps;
    try {
      for (var r = e.type, u = t.attributes; u.length; )
        t.removeAttributeNode(u[0]);
      Tt(t, r, a), t[wt] = e, t[qt] = a;
    } catch (o) {
      Ce(e, e.return, o);
    }
  }
  var Lu = !1, rn = null;
  function ty(e) {
    (e.tag === 30 || (e.subtreeFlags & 33554432) !== 0) && (Lu = !0);
  }
  var Xn = null;
  function ny() {
    var e = Xn;
    return Xn = null, e;
  }
  var jt = 0;
  function Er(e, t, a, r, u) {
    return jt = 0, iy(
      e.child,
      t,
      a,
      r,
      u
    );
  }
  function iy(e, t, a, r, u) {
    for (var o = !1; e !== null; ) {
      if (e.tag === 5) {
        var h = e.stateNode;
        if (r !== null) {
          var p = gd(h);
          r.push(p), p.view && (o = !0);
        } else
          o || gd(h).view && (o = !0);
        Lu = !0, nv(
          h,
          jt === 0 ? t : t + "_" + jt,
          a
        ), jt++;
      } else (e.tag !== 22 || e.memoizedState === null) && (e.tag === 30 && u || iy(
        e.child,
        t,
        a,
        r,
        u
      ) && (o = !0));
      e = e.sibling;
    }
    return o;
  }
  function In(e, t) {
    for (; e !== null; )
      e.tag === 5 ? iv(e.stateNode, e.memoizedProps) : (e.tag !== 22 || e.memoizedState === null) && (e.tag === 30 && t || In(
        e.child,
        t
      )), e = e.sibling;
  }
  function ku(e) {
    if ((e.subtreeFlags & 18874368) !== 0)
      for (e = e.child; e !== null; ) {
        if ((e.tag !== 22 || e.memoizedState === null) && (ku(e), e.tag === 30 && (e.flags & 18874368) !== 0 && e.stateNode.paired)) {
          var t = e.memoizedProps;
          if (t.name == null || t.name === "auto")
            throw Error(s(544));
          var a = t.name;
          t = oi(t.default, t.share), t !== "none" && (Er(
            e,
            a,
            t,
            null,
            !1
          ) || In(e.child, !1));
        }
        e = e.sibling;
      }
  }
  function Uf(e, t) {
    if (e.tag === 30) {
      var a = e.stateNode, r = e.memoizedProps, u = ui(r, a), o = oi(
        r.default,
        a.paired ? r.share : r.enter
      );
      o !== "none" ? Er(e, u, o, null, !1) ? (ku(e), a.paired || t || Cr(e, r.onEnter)) : In(e.child, !1) : ku(e);
    } else if ((e.subtreeFlags & 33554432) !== 0)
      for (e = e.child; e !== null; )
        Uf(e, t), e = e.sibling;
    else ku(e);
  }
  function $f(e) {
    if (rn !== null && rn.size !== 0) {
      var t = rn;
      if ((e.subtreeFlags & 18874368) !== 0)
        for (e = e.child; e !== null; ) {
          if (e.tag !== 22 || e.memoizedState === null) {
            if (e.tag === 30 && (e.flags & 18874368) !== 0) {
              var a = e.memoizedProps, r = a.name;
              if (r != null && r !== "auto") {
                var u = t.get(r);
                if (u !== void 0) {
                  var o = oi(
                    a.default,
                    a.share
                  );
                  if (o !== "none" && (Er(
                    e,
                    r,
                    o,
                    null,
                    !1
                  ) ? (o = e.stateNode, u.paired = o, o.paired = u, Cr(e, a.onShare)) : In(e.child, !1)), t.delete(r), t.size === 0) break;
                }
              }
            }
            $f(e);
          }
          e = e.sibling;
        }
    }
  }
  function Lf(e) {
    if (e.tag === 30) {
      var t = e.memoizedProps, a = ui(t, e.stateNode), r = rn !== null ? rn.get(a) : void 0, u = oi(
        t.default,
        r !== void 0 ? t.share : t.exit
      );
      u !== "none" && (Er(e, a, u, null, !1) ? r !== void 0 ? (u = e.stateNode, r.paired = u, u.paired = r, rn.delete(a), Cr(e, t.onShare)) : Cr(e, t.onExit) : In(e.child, !1)), rn !== null && $f(e);
    } else if ((e.subtreeFlags & 33554432) !== 0)
      for (e = e.child; e !== null; )
        Lf(e), e = e.sibling;
    else
      rn !== null && $f(e);
  }
  function ay(e) {
    for (e = e.child; e !== null; ) {
      if (e.tag === 30) {
        var t = e.memoizedProps, a = ui(t, e.stateNode);
        t = oi(t.default, t.update), e.flags &= -5, t !== "none" && Er(
          e,
          a,
          t,
          e.memoizedState = [],
          !1
        );
      } else
        (e.subtreeFlags & 33554432) !== 0 && ay(e);
      e = e.sibling;
    }
  }
  function kf(e) {
    if ((e.subtreeFlags & 18874368) !== 0)
      for (e = e.child; e !== null; ) {
        if (e.tag !== 22 || e.memoizedState === null) {
          if (e.tag === 30 && (e.flags & 18874368) !== 0) {
            var t = e.stateNode;
            t.paired !== null && (t.paired = null, In(e.child, !1));
          }
          kf(e);
        }
        e = e.sibling;
      }
  }
  function Gu(e) {
    if (e.tag === 30)
      e.stateNode.paired = null, In(e.child, !1), kf(e);
    else if ((e.subtreeFlags & 33554432) !== 0)
      for (e = e.child; e !== null; )
        Gu(e), e = e.sibling;
    else kf(e);
  }
  function ry(e) {
    for (e = e.child; e !== null; )
      e.tag === 30 ? In(e.child, !1) : (e.subtreeFlags & 33554432) !== 0 && ry(e), e = e.sibling;
  }
  function Gf(e, t, a, r, u, o, h) {
    for (var p = !1; t !== null; ) {
      if (t.tag === 5) {
        var S = t.stateNode;
        if (o !== null && jt < o.length) {
          var M = o[jt], C = gd(S);
          (M.view || C.view) && (p = !0);
          var L;
          if (L = (e.flags & 4) === 0)
            if (C.clip) L = !0;
            else {
              L = M.rect;
              var z = C.rect;
              L = L.y !== z.y || L.x !== z.x || L.height !== z.height || L.width !== z.width;
            }
          L && (e.flags |= 4), C.abs ? C = !M.abs : (M = M.rect, C = C.rect, C = M.height !== C.height || M.width !== C.width), C && (e.flags |= 32);
        } else e.flags |= 32;
        (e.flags & 4) !== 0 && nv(
          S,
          jt === 0 ? a : a + "_" + jt,
          u
        ), p && (e.flags & 4) !== 0 || (Xn === null && (Xn = []), Xn.push(
          S,
          jt === 0 ? r : r + "_" + jt,
          t.memoizedProps
        )), jt++;
      } else (t.tag !== 22 || t.memoizedState === null) && (t.tag === 30 && h ? e.flags |= t.flags & 32 : Gf(
        e,
        t.child,
        a,
        r,
        u,
        o,
        h
      ) && (p = !0));
      t = t.sibling;
    }
    return p;
  }
  function ly(e, t) {
    for (e = e.child; e !== null; ) {
      if (e.tag === 30) {
        var a = e.memoizedProps, r = e.stateNode, u = ui(a, r), o = oi(a.default, a.update), h;
        h = e.memoizedState, e.memoizedState = null, r = e;
        var p = e.child;
        jt = 0, u = Gf(
          r,
          p,
          u,
          u,
          o,
          h,
          !1
        ), (e.flags & 4) !== 0 && u && Cr(e, a.onUpdate);
      } else
        (e.subtreeFlags & 33554432) !== 0 && ly(e);
      e = e.sibling;
    }
  }
  var ht = !1, Ne = !1, Kn = !1, Vf = !1, sy = typeof WeakSet == "function" ? WeakSet : Set, mt = null, Qn = !1, ql = !1, Vu = !1, Bf = !1;
  function N1(e, t, a) {
    if (e = e.containerInfo, fd = Hr, e = fp(e), Tc(e)) {
      if ("selectionStart" in e)
        var r = {
          start: e.selectionStart,
          end: e.selectionEnd
        };
      else
        e: {
          r = (r = e.ownerDocument) && r.defaultView || window;
          var u = r.getSelection && r.getSelection();
          if (u && u.rangeCount !== 0) {
            r = u.anchorNode;
            var o = u.anchorOffset, h = u.focusNode;
            u = u.focusOffset;
            try {
              r.nodeType, h.nodeType;
            } catch {
              r = null;
              break e;
            }
            var p = 0, S = -1, M = -1, C = 0, L = 0, z = e, R = null;
            t: for (; ; ) {
              for (var K; z !== r || o !== 0 && z.nodeType !== 3 || (S = p + o), z !== h || u !== 0 && z.nodeType !== 3 || (M = p + u), z.nodeType === 3 && (p += z.nodeValue.length), (K = z.firstChild) !== null; )
                R = z, z = K;
              for (; ; ) {
                if (z === e) break t;
                if (R === r && ++C === o && (S = p), R === h && ++L === u && (M = p), (K = z.nextSibling) !== null) break;
                z = R, R = z.parentNode;
              }
              z = K;
            }
            r = S === -1 || M === -1 ? null : { start: S, end: M };
          } else r = null;
        }
      r = r || { start: 0, end: 0 };
    } else r = null;
    for (dd = { focusedElem: e, selectionRange: r }, Hr = !1, a = (a & 335544064) === a, mt = t, t = a ? 9270 : 1024; mt !== null; ) {
      if (e = mt, a && (r = e.deletions, r !== null))
        for (o = 0; o < r.length; o++)
          a && Lf(r[o]);
      if (e.alternate === null && (e.flags & 2) !== 0)
        a && ty(e), Bu(a);
      else {
        if (e.tag === 22) {
          if (r = e.alternate, e.memoizedState !== null) {
            r !== null && r.memoizedState === null && a && Lf(r), Bu(a);
            continue;
          } else if (r !== null && r.memoizedState !== null) {
            a && ty(e), Bu(a);
            continue;
          }
        }
        r = e.child, (e.subtreeFlags & t) !== 0 && r !== null ? (r.return = e, mt = r) : (a && ay(e), Bu(a));
      }
    }
    rn = null;
  }
  function Bu(e) {
    for (; mt !== null; ) {
      var t = mt, a = e, r = t.alternate, u = t.flags;
      switch (t.tag) {
        case 0:
        case 11:
        case 15:
          break;
        case 1:
          if ((u & 1024) !== 0 && r !== null) {
            a = void 0, u = r.memoizedProps, r = r.memoizedState;
            var o = t.stateNode;
            try {
              var h = Ua(
                t.type,
                u
              );
              a = o.getSnapshotBeforeUpdate(
                h,
                r
              ), o.__reactInternalSnapshotBeforeUpdate = a;
            } catch (p) {
              Ce(t, t.return, p);
            }
          }
          break;
        case 3:
          if ((u & 1024) !== 0) {
            if (r = t.stateNode.containerInfo, a = r.nodeType, a === 9)
              bd(r);
            else if (a === 1)
              switch (r.nodeName) {
                case "HEAD":
                case "HTML":
                case "BODY":
                  bd(r);
                  break;
                default:
                  r.textContent = "";
              }
          }
          break;
        case 5:
        case 26:
        case 27:
        case 6:
        case 4:
        case 17:
          break;
        case 30:
          a && r !== null && (a = ui(
            r.memoizedProps,
            r.stateNode
          ), u = t.memoizedProps, u = oi(u.default, u.update), u !== "none" && Er(
            r,
            a,
            u,
            r.memoizedState = [],
            !0
          ));
          break;
        default:
          if ((u & 1024) !== 0) throw Error(s(163));
      }
      if (r = t.sibling, r !== null) {
        r.return = t.return, mt = r;
        break;
      }
      mt = t.return;
    }
  }
  function uy(e, t, a) {
    var r = a.flags;
    switch (a.tag) {
      case 0:
      case 11:
      case 15:
        Zn(e, a), r & 4 && Vl(5, a);
        break;
      case 1:
        if (Zn(e, a), r & 4)
          if (e = a.stateNode, t === null)
            try {
              e.componentDidMount();
            } catch (h) {
              Ce(a, a.return, h);
            }
          else {
            var u = Ua(
              a.type,
              t.memoizedProps
            );
            t = t.memoizedState;
            try {
              e.componentDidUpdate(
                u,
                t,
                e.__reactInternalSnapshotBeforeUpdate
              );
            } catch (h) {
              Ce(
                a,
                a.return,
                h
              );
            }
          }
        r & 64 && Zg(a), r & 512 && Fn(a, a.return);
        break;
      case 3:
        if (Zn(e, a), r & 64 && (e = a.updateQueue, e !== null)) {
          if (t = null, a.child !== null)
            switch (a.child.tag) {
              case 27:
              case 5:
                t = a.child.stateNode;
                break;
              case 1:
                t = a.child.stateNode;
            }
          try {
            Vp(e, t);
          } catch (h) {
            Ce(a, a.return, h);
          }
        }
        break;
      case 27:
        t === null && r & 4 && ey(a);
      case 26:
      case 5:
        Zn(e, a), t === null && r & 4 && Of(a), r & 512 && Fn(a, a.return);
        break;
      case 12:
        Zn(e, a);
        break;
      case 31:
        Zn(e, a), r & 4 && dy(e, a);
        break;
      case 13:
        Zn(e, a), r & 4 && hy(e, a), r & 64 && (e = a.memoizedState, e !== null && (e = e.dehydrated, e !== null && (a = q1.bind(
          null,
          a
        ), _2(e, a))));
        break;
      case 22:
        if (r = a.memoizedState !== null || ht, !r) {
          var o = t !== null && t.memoizedState !== null || Ne;
          t = ht, u = Ne, ht = r, (Ne = o) && !u ? (r = 2, (a.subtreeFlags & 8772) !== 0 && (r |= 1), Dn(
            e,
            a,
            r
          )) : Zn(e, a), ht = t, Ne = u;
        }
        break;
      case 30:
        Zn(e, a), r & 512 && Fn(a, a.return);
        break;
      case 7:
        r & 512 && Fn(a, a.return);
      default:
        Zn(e, a);
    }
  }
  function qf(e, t) {
    for (e = e.child; e !== null; )
      oy(e, t), e = e.sibling;
  }
  function oy(e, t) {
    switch (e.tag) {
      case 5:
      case 26:
        try {
          var a = e.stateNode;
          if (t) {
            var r = a.style;
            typeof r.setProperty == "function" ? r.setProperty("display", "none", "important") : r.display = "none";
          } else {
            var u = e.stateNode, o = e.memoizedProps.style, h = o != null && o.hasOwnProperty("display") ? o.display : null;
            u.style.display = h == null || typeof h == "boolean" ? "" : ("" + h).trim();
          }
        } catch (S) {
          Ce(e, e.return, S);
        }
        Hf(e, t);
        break;
      case 6:
        try {
          e.stateNode.nodeValue = t ? "" : e.memoizedProps, ze = !0;
        } catch (S) {
          Ce(e, e.return, S);
        }
        break;
      case 18:
        try {
          var p = e.stateNode;
          t ? tv(p, !0) : tv(e.stateNode, !1);
        } catch (S) {
          Ce(e, e.return, S);
        }
        break;
      case 22:
      case 23:
        e.memoizedState === null && qf(e, t);
        break;
      default:
        qf(e, t);
    }
  }
  function Hf(e, t) {
    if (e.subtreeFlags & 67108864)
      for (e = e.child; e !== null; ) {
        e: {
          var a = e, r = t;
          switch (a.tag) {
            case 4:
              oy(a, r);
              break e;
            case 22:
              a.memoizedState === null && Hf(a, r);
              break e;
            default:
              Hf(a, r);
          }
        }
        e = e.sibling;
      }
  }
  function cy(e) {
    var t = e.alternate;
    t !== null && (e.alternate = null, cy(t)), e.child = null, e.deletions = null, e.sibling = null, e.tag === 5 && (t = e.stateNode, t !== null && Fs(t)), e.stateNode = null, e.return = null, e.dependencies = null, e.memoizedProps = null, e.memoizedState = null, e.pendingProps = null, e.stateNode = null, e.updateQueue = null;
  }
  var Fe = null, Yt = !1;
  function Rn(e, t, a) {
    for (a = a.child; a !== null; )
      fy(e, t, a), a = a.sibling;
  }
  function fy(e, t, a) {
    if (Wt && typeof Wt.onCommitFiberUnmount == "function")
      try {
        Wt.onCommitFiberUnmount(cl, a);
      } catch {
      }
    switch (a.tag) {
      case 26:
        Ne || Et(a, t), Rn(
          e,
          t,
          a
        ), a.memoizedState ? a.memoizedState.count-- : a.stateNode && !Ne && (a = a.stateNode, a.parentNode.removeChild(a));
        break;
      case 27:
        Ne || Et(a, t), Bl(a);
        var r = Fe, u = Yt;
        Ii(a.type) && (Fe = a.stateNode, Yt = !1), Rn(
          e,
          t,
          a
        ), pv(
          a.stateNode,
          a.type,
          a.memoizedProps
        ), Fe = r, Yt = u;
        break;
      case 5:
        Ne || Et(a, t), Bl(a);
      case 6:
        if (a.tag === 6 && Bl(a), r = Fe, u = Yt, Fe = null, Rn(
          e,
          t,
          a
        ), Fe = r, Yt = u, Fe !== null)
          if (Yt)
            try {
              (Fe.nodeType === 9 ? Fe.body : Fe.nodeName === "HTML" ? Fe.ownerDocument.body : Fe).removeChild(a.stateNode), ze = !0;
            } catch (o) {
              Ce(
                a,
                t,
                o
              );
            }
          else
            try {
              Fe.removeChild(a.stateNode), ze = !0;
            } catch (o) {
              Ce(
                a,
                t,
                o
              );
            }
        break;
      case 18:
        Fe !== null && (Yt ? (e = Fe, ev(
          e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e,
          a.stateNode
        ), jr(e)) : ev(Fe, a.stateNode));
        break;
      case 4:
        r = Fe, u = Yt, Fe = a.stateNode.containerInfo, Yt = !0, Rn(
          e,
          t,
          a
        ), Fe = r, Yt = u;
        break;
      case 0:
      case 11:
      case 14:
      case 15:
        Bi(2, a, t), Ne || Bi(4, a, t), Rn(
          e,
          t,
          a
        );
        break;
      case 1:
        Ne || (Et(a, t), r = a.stateNode, typeof r.componentWillUnmount == "function" && Pg(
          a,
          t,
          r
        )), Rn(
          e,
          t,
          a
        );
        break;
      case 21:
        Rn(
          e,
          t,
          a
        );
        break;
      case 22:
        Ne = (r = Ne) || a.memoizedState !== null, Rn(
          e,
          t,
          a
        ), Ne = r;
        break;
      case 30:
        Et(a, t), Rn(
          e,
          t,
          a
        );
        break;
      case 7:
        Ne || Et(a, t), Rn(
          e,
          t,
          a
        );
        break;
      default:
        Rn(
          e,
          t,
          a
        );
    }
  }
  function dy(e, t) {
    if (t.memoizedState === null && (e = t.alternate, e !== null && (e = e.memoizedState, e !== null))) {
      e = e.dehydrated;
      try {
        jr(e);
      } catch (a) {
        Ce(t, t.return, a);
      }
    }
  }
  function hy(e, t) {
    if (t.memoizedState === null && (e = t.alternate, e !== null && (e = e.memoizedState, e !== null && (e = e.dehydrated, e !== null))))
      try {
        jr(e);
      } catch (a) {
        Ce(t, t.return, a);
      }
  }
  function O1(e) {
    switch (e.tag) {
      case 31:
      case 13:
      case 19:
        var t = e.stateNode;
        return t === null && (t = e.stateNode = new sy()), t;
      case 22:
        return e = e.stateNode, t = e._retryCache, t === null && (t = e._retryCache = new sy()), t;
      default:
        throw Error(s(435, e.tag));
    }
  }
  function qu(e, t) {
    var a = O1(e);
    t.forEach(function(r) {
      if (!a.has(r)) {
        a.add(r);
        var u = H1.bind(null, e, r);
        r.then(u, u);
      }
    });
  }
  function Ut(e, t, a) {
    var r = t.deletions;
    if (r !== null)
      for (var u = 0; u < r.length; u++) {
        var o = r[u], h = e, p = t, S = p;
        e: for (; S !== null; ) {
          switch (S.tag) {
            case 27:
              if (Ii(S.type)) {
                Fe = S.stateNode, Yt = !1;
                break e;
              }
              break;
            case 5:
              Fe = S.stateNode, Yt = !1;
              break e;
            case 3:
            case 4:
              Fe = S.stateNode.containerInfo, Yt = !0;
              break e;
          }
          S = S.return;
        }
        if (Fe === null) throw Error(s(160));
        fy(h, p, o), Fe = null, Yt = !1, h = o.alternate, h !== null && (h.return = null), o.return = null;
      }
    if (t.subtreeFlags & 13886)
      for (t = t.child; t !== null; )
        my(t, e, a), t = t.sibling;
  }
  var Cn = null;
  function my(e, t, a) {
    var r = e.alternate, u = e.flags;
    switch (e.tag) {
      case 0:
      case 11:
      case 14:
      case 15:
        if (u & 4 && (r = e.updateQueue, r = r !== null ? r.events : null, r !== null))
          for (var o = 0; o < r.length; o++) {
            var h = r[o];
            h.ref.impl = h.nextImpl;
          }
        Ut(t, e, a), $t(e), u & 4 && (Bi(3, e, e.return), Vl(3, e), Bi(5, e, e.return));
        break;
      case 1:
        Ut(t, e, a), $t(e), u & 512 && (Ne || r === null || Et(r, r.return)), u & 64 && ht && (e = e.updateQueue, e !== null && (t = e.callbacks, t !== null && (a = e.shared.hiddenCallbacks, e.shared.hiddenCallbacks = a === null ? t : a.concat(t))));
        break;
      case 26:
        if (o = Cn, Ut(t, e, a), $t(e), u & 512 && (Ne || r === null || Et(r, r.return)), u & 4)
          if (u = r !== null ? r.memoizedState : null, a = e.memoizedState, r === null)
            if (a === null)
              if (e.stateNode === null)
                if (ht)
                  e.stateNode = Py(
                    e.type,
                    e.memoizedProps,
                    t.containerInfo,
                    e
                  );
                else {
                  e: {
                    t = e.type, a = e.memoizedProps, u = o.ownerDocument || o;
                    t: switch (t) {
                      case "title":
                        r = u.getElementsByTagName("title")[0], (!r || r[hl] || r[wt] || r.namespaceURI === "http://www.w3.org/2000/svg" || r.hasAttribute("itemprop")) && (r = u.createElement(t), u.head.insertBefore(
                          r,
                          u.querySelector("head > title")
                        )), Tt(r, t, a), r[wt] = e, ft(r), t = r;
                        break e;
                      case "link":
                        if (o = Sv(
                          "link",
                          "href",
                          u
                        ).get(t + (a.href || ""))) {
                          for (h = 0; h < o.length; h++)
                            if (r = o[h], r.getAttribute("href") === (a.href == null || a.href === "" ? null : a.href) && r.getAttribute("rel") === (a.rel == null ? null : a.rel) && r.getAttribute("title") === (a.title == null ? null : a.title) && r.getAttribute("crossorigin") === (a.crossOrigin == null ? null : a.crossOrigin)) {
                              o.splice(h, 1);
                              break t;
                            }
                        }
                        r = u.createElement(t), Tt(r, t, a), u.head.appendChild(r);
                        break;
                      case "meta":
                        if (o = Sv(
                          "meta",
                          "content",
                          u
                        ).get(t + (a.content || ""))) {
                          for (h = 0; h < o.length; h++)
                            if (r = o[h], r.getAttribute("content") === (a.content == null ? null : "" + a.content) && r.getAttribute("name") === (a.name == null ? null : a.name) && r.getAttribute("property") === (a.property == null ? null : a.property) && r.getAttribute("http-equiv") === (a.httpEquiv == null ? null : a.httpEquiv) && r.getAttribute("charset") === (a.charSet == null ? null : a.charSet)) {
                              o.splice(h, 1);
                              break t;
                            }
                        }
                        r = u.createElement(t), Tt(r, t, a), u.head.appendChild(r);
                        break;
                      default:
                        throw Error(s(468, t));
                    }
                    r[wt] = e, ft(r), t = r;
                  }
                  e.stateNode = t;
                }
              else
                ht || zd(o, e.type, e.stateNode);
            else
              e.stateNode = wv(
                o,
                a,
                e.memoizedProps
              );
          else
            u !== a ? (u === null ? (t = r.stateNode, t === null || Ne || t.parentNode.removeChild(t)) : u.count--, a === null ? ht || zd(o, e.type, e.stateNode) : wv(o, a, e.memoizedProps)) : a === null && e.stateNode !== null && Rf(
              e,
              e.memoizedProps,
              r.memoizedProps
            );
        break;
      case 27:
        Ut(t, e, a), $t(e), u & 512 && (Ne || r === null || Et(r, r.return)), r !== null && u & 4 && Rf(
          e,
          e.memoizedProps,
          r.memoizedProps
        );
        break;
      case 5:
        if (o = Kn, Kn = !1, Ut(t, e, a), Kn = o, $t(e), u & 512 && (Ne || r === null || Et(r, r.return)), e.flags & 32) {
          t = e.stateNode;
          try {
            lr(t, ""), ze = !0;
          } catch (C) {
            Ce(e, e.return, C);
          }
        }
        u & 4 && e.stateNode != null && (t = e.memoizedProps, Rf(
          e,
          t,
          r !== null ? r.memoizedProps : t
        )), u & 1024 && (Vf = !0);
        break;
      case 6:
        if (Ut(t, e, a), $t(e), u & 4) {
          if (e.stateNode === null)
            throw Error(s(162));
          t = e.memoizedProps, a = e.stateNode;
          try {
            a.nodeValue = t, ze = !0;
          } catch (C) {
            Ce(e, e.return, C);
          }
        }
        break;
      case 3:
        if (ze = !1, no = null, o = Cn, Cn = Zl(t.containerInfo), Ut(t, e, a), Cn = o, $t(e), u & 4 && r !== null && r.memoizedState.isDehydrated)
          try {
            jr(t.containerInfo);
          } catch (C) {
            Ce(e, e.return, C);
          }
        Vf && (Vf = !1, py(e)), ze = !1;
        break;
      case 4:
        u = Kn, Kn = ht, r = $m(), o = Cn, Cn = Zl(
          e.stateNode.containerInfo
        ), Ut(t, e, a), $t(e), Cn = o, ze && ql && (Vu = !0), ze = r, Kn = u;
        break;
      case 12:
        Ut(t, e, a), $t(e);
        break;
      case 31:
        Ut(t, e, a), $t(e), u & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, qu(e, t)));
        break;
      case 13:
        Ut(t, e, a), $t(e), e.child.flags & 8192 && e.memoizedState !== null != (r !== null && r.memoizedState !== null) && (Yu = Jt()), u & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, qu(e, t)));
        break;
      case 22:
        o = e.memoizedState !== null, h = r !== null && r.memoizedState !== null;
        var p = ht, S = Ne, M = Kn;
        ht = p || o, Kn = M || o, Ne = S || h, Ut(t, e, a), Ne = S, Kn = M, ht = p, $t(e), u & 8192 && (t = e.stateNode, t._visibility = o ? t._visibility & -2 : t._visibility | 1, !o || r === null || h || ht || Ne || (t = h || Ne, a = ht, r = Ne, ht = o || ht, Ne = t, qi(e, 2), ht = a, Ne = r), !o && Kn || qf(e, o)), u & 4 && (t = e.updateQueue, t !== null && (a = t.retryQueue, a !== null && (t.retryQueue = null, qu(e, a))));
        break;
      case 19:
        Ut(t, e, a), $t(e), u & 4 && (t = e.updateQueue, t !== null && (e.updateQueue = null, qu(e, t)));
        break;
      case 30:
        u & 512 && (Ne || r === null || Et(r, r.return)), u = $m(), o = ql, h = (a & 335544064) === a, p = e.memoizedProps, ql = h && oi(
          p.default,
          p.update
        ) !== "none", Ut(t, e, a), $t(e), h && r !== null && ze && (e.flags |= 4), ql = o, ze = u;
        break;
      case 21:
        break;
      case 7:
        u & 512 && (Ne || r === null || Et(r, r.return)), r && r.stateNode !== null && (r.stateNode._fragmentFiber = e);
      default:
        Ut(t, e, a), $t(e);
    }
  }
  function $t(e) {
    var t = e.flags;
    if (t & 2) {
      try {
        for (var a, r = e.return; r !== null; ) {
          if (Wg(r)) {
            a = r;
            break;
          }
          r = r.return;
        }
        r = null;
        for (var u = e.return; u !== null; ) {
          if (Nf(u)) {
            var o = u.stateNode;
            r === null ? r = [o] : r.push(o);
          }
          if (Mf(u)) break;
          u = u.return;
        }
        var h = r;
        if (a == null) throw Error(s(160));
        switch (a.tag) {
          case 27:
            var p = a.stateNode, S = Cf(e);
            $u(
              e,
              S,
              p,
              h
            );
            break;
          case 5:
            var M = a.stateNode;
            a.flags & 32 && (lr(M, ""), a.flags &= -33);
            var C = Cf(e);
            $u(
              e,
              C,
              M,
              h
            );
            break;
          case 3:
          case 4:
            var L = a.stateNode.containerInfo, z = Cf(e);
            Df(
              e,
              z,
              L,
              h
            );
            break;
          default:
            throw Error(s(161));
        }
      } catch (R) {
        Ce(e, e.return, R);
      }
      e.flags &= -3;
    }
    t & 4096 && (e.flags &= -4097);
  }
  function py(e) {
    if (e.subtreeFlags & 1024)
      for (e = e.child; e !== null; ) {
        var t = e;
        py(t), t.tag === 5 && t.flags & 1024 && (t = t.stateNode, Hr = !0, t.reset(), Hr = !1), e = e.sibling;
      }
  }
  function Tr(e, t) {
    if (t.subtreeFlags & 9270)
      for (t = t.child; t !== null; )
        gy(t, e), t = t.sibling;
    else ly(t);
  }
  function gy(e, t) {
    var a = e.alternate;
    if (a === null) Uf(e, !1);
    else
      switch (e.tag) {
        case 3:
          if (Bf = Qn = !1, ny(), Tr(t, e), !Qn && !Vu) {
            if (e = Xn, e !== null)
              for (var r = 0; r < e.length; r += 3) {
                a = e[r];
                var u = e[r + 1];
                iv(a, e[r + 2]), a = a.ownerDocument.documentElement, a !== null && a.animate(
                  { opacity: [0, 0], pointerEvents: ["none", "none"] },
                  {
                    duration: 0,
                    fill: "forwards",
                    pseudoElement: "::view-transition-group(" + u + ")"
                  }
                );
              }
            e = t.containerInfo, e = e.nodeType === 9 ? e.documentElement : e.ownerDocument.documentElement, e !== null && e.style.viewTransitionName === "" && (e.style.viewTransitionName = "none", e.animate(
              { opacity: [0, 0], pointerEvents: ["none", "none"] },
              {
                duration: 0,
                fill: "forwards",
                pseudoElement: "::view-transition-group(root)"
              }
            ), e.animate(
              { width: [0, 0], height: [0, 0] },
              {
                duration: 0,
                fill: "forwards",
                pseudoElement: "::view-transition"
              }
            )), Bf = !0;
          }
          Xn = null;
          break;
        case 5:
          Tr(t, e);
          break;
        case 4:
          r = Qn, Qn = !1, Tr(t, e), Qn && (Vu = !0), Qn = r;
          break;
        case 22:
          e.memoizedState === null && (a.memoizedState !== null ? Uf(e, !1) : Tr(t, e));
          break;
        case 30:
          r = Qn, u = ny(), Qn = !1, Tr(t, e), Qn && (e.flags |= 4);
          var o = e.memoizedProps, h = e.stateNode;
          t = ui(o, h), h = ui(a.memoizedProps, h);
          var p = oi(o.default, o.update);
          p === "none" ? t = !1 : (o = a.memoizedState, a.memoizedState = null, a = e.child, jt = 0, t = Gf(
            e,
            a,
            t,
            h,
            p,
            o,
            !0
          ), jt !== (o === null ? 0 : o.length) && (e.flags |= 32)), (e.flags & 4) !== 0 && t ? (Cr(
            e,
            e.memoizedProps.onUpdate
          ), Xn = u) : u !== null && (u.push.apply(u, Xn), Xn = u), Qn = (e.flags & 32) !== 0 ? !0 : r;
          break;
        default:
          Tr(t, e);
      }
  }
  function Zn(e, t) {
    if (t.subtreeFlags & 8772)
      for (t = t.child; t !== null; )
        uy(e, t.alternate, t), t = t.sibling;
  }
  function qi(e, t) {
    for (e = e.child; e !== null; ) {
      var a = e, r = t;
      switch (a.tag) {
        case 0:
        case 11:
        case 14:
        case 15:
          Bi(4, a, a.return), qi(
            a,
            r
          );
          break;
        case 1:
          Et(a, a.return);
          var u = a.stateNode;
          typeof u.componentWillUnmount == "function" && Pg(
            a,
            a.return,
            u
          ), qi(
            a,
            r
          );
          break;
        case 27:
          (r & 2) !== 0 && pv(
            a.stateNode,
            a.type,
            a.memoizedProps
          );
        case 5:
          Et(a, a.return), a.tag !== 5 && a.tag !== 27 || Bl(a), qi(
            a,
            r
          );
          break;
        case 6:
          Bl(a);
          break;
        case 26:
          Et(a, a.return), u = a.stateNode, a.memoizedState !== null || u === null || Ne || u.parentNode.removeChild(u), qi(
            a,
            r
          );
          break;
        case 22:
          a.memoizedState === null && qi(
            a,
            r
          );
          break;
        case 30:
          Et(a, a.return), qi(
            a,
            r
          );
          break;
        case 7:
          Et(a, a.return);
        default:
          qi(
            a,
            r
          );
      }
      e = e.sibling;
    }
  }
  function Dn(e, t, a) {
    for (a = (t.subtreeFlags & 8772) !== 0 ? a : a & -2, t = t.child; t !== null; ) {
      var r = t.alternate, u = e, o = t, h = o.flags, p = (a & 1) !== 0;
      switch (o.tag) {
        case 0:
        case 11:
        case 15:
          Dn(
            u,
            o,
            a
          ), Vl(4, o);
          break;
        case 1:
          if (Dn(
            u,
            o,
            a
          ), r = o, u = r.stateNode, typeof u.componentDidMount == "function")
            try {
              u.componentDidMount();
            } catch (C) {
              Ce(r, r.return, C);
            }
          if (r = o, u = r.updateQueue, u !== null) {
            var S = r.stateNode;
            try {
              var M = u.shared.hiddenCallbacks;
              if (M !== null)
                for (u.shared.hiddenCallbacks = null, u = 0; u < M.length; u++)
                  Gp(M[u], S);
            } catch (C) {
              Ce(r, r.return, C);
            }
          }
          p && h & 64 && Zg(o), Fn(o, o.return);
          break;
        case 27:
          (a & 2) !== 0 && ey(o);
        case 5:
          o.tag !== 5 && o.tag !== 27 || Jg(o), Dn(
            u,
            o,
            a
          ), p && r === null && h & 4 && Of(o), Fn(o, o.return);
          break;
        case 6:
          Jg(o);
          break;
        case 26:
          S = o.stateNode, o.memoizedState !== null || S === null || ht || zd(
            Zl(S.ownerDocument),
            o.type,
            S
          ), Dn(
            u,
            o,
            a
          ), p && r === null && h & 4 && Of(o), Fn(o, o.return);
          break;
        case 12:
          Dn(
            u,
            o,
            a
          );
          break;
        case 31:
          Dn(
            u,
            o,
            a
          ), p && h & 4 && dy(u, o);
          break;
        case 13:
          Dn(
            u,
            o,
            a
          ), p && h & 4 && hy(u, o);
          break;
        case 22:
          o.memoizedState === null && Dn(
            u,
            o,
            a
          ), Fn(o, o.return);
          break;
        case 30:
          Dn(
            u,
            o,
            a
          ), Fn(o, o.return);
          break;
        case 7:
          Fn(o, o.return);
        default:
          Dn(
            u,
            o,
            a
          );
      }
      t = t.sibling;
    }
  }
  function jf(e, t) {
    var a = null;
    e !== null && e.memoizedState !== null && e.memoizedState.cachePool !== null && (a = e.memoizedState.cachePool.pool), e = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (e = t.memoizedState.cachePool.pool), e !== a && (e != null && e.refCount++, a != null && zl(a));
  }
  function Yf(e, t) {
    e = null, t.alternate !== null && (e = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== e && (t.refCount++, e != null && zl(e));
  }
  function bn(e, t, a, r) {
    var u = (a & 335544064) === a;
    if (t.subtreeFlags & (u ? 10262 : 10256))
      for (t = t.child; t !== null; )
        yy(
          e,
          t,
          a,
          r
        ), t = t.sibling;
    else u && ry(t);
  }
  function yy(e, t, a, r) {
    var u = (a & 335544064) === a;
    u && t.alternate === null && t.return !== null && t.return.alternate !== null && Gu(t);
    var o = t.flags;
    switch (t.tag) {
      case 0:
      case 11:
      case 15:
        bn(
          e,
          t,
          a,
          r
        ), o & 2048 && Vl(9, t);
        break;
      case 1:
        bn(
          e,
          t,
          a,
          r
        );
        break;
      case 3:
        bn(
          e,
          t,
          a,
          r
        ), u && Bf && (e = e.containerInfo, e = e.nodeType === 9 ? e.body : e.nodeName === "HTML" ? e.ownerDocument.body : e, e.style.viewTransitionName === "root" && (e.style.viewTransitionName = ""), e = e.ownerDocument.documentElement, e !== null && e.style.viewTransitionName === "none" && (e.style.viewTransitionName = "")), o & 2048 && (o = null, t.alternate !== null && (o = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== o && (t.refCount++, o != null && zl(o)));
        break;
      case 12:
        if (o & 2048) {
          bn(
            e,
            t,
            a,
            r
          ), o = t.stateNode;
          try {
            var h = t.memoizedProps, p = h.id, S = h.onPostCommit;
            typeof S == "function" && S(
              p,
              t.alternate === null ? "mount" : "update",
              o.passiveEffectDuration,
              -0
            );
          } catch (M) {
            Ce(t, t.return, M);
          }
        } else
          bn(
            e,
            t,
            a,
            r
          );
        break;
      case 31:
        bn(
          e,
          t,
          a,
          r
        );
        break;
      case 13:
        bn(
          e,
          t,
          a,
          r
        );
        break;
      case 23:
        break;
      case 22:
        h = t.stateNode, p = t.alternate, t.memoizedState !== null ? (u && p !== null && p.memoizedState === null && Gu(p), h._visibility & 2 ? bn(
          e,
          t,
          a,
          r
        ) : Hl(
          e,
          t
        )) : (u && p !== null && p.memoizedState !== null && Gu(t), h._visibility & 2 ? bn(
          e,
          t,
          a,
          r
        ) : (h._visibility |= 2, zr(
          e,
          t,
          a,
          r,
          (t.subtreeFlags & 10256) !== 0 || !1
        ))), o & 2048 && jf(p, t);
        break;
      case 24:
        bn(
          e,
          t,
          a,
          r
        ), o & 2048 && Yf(t.alternate, t);
        break;
      case 30:
        u && (o = t.alternate, o !== null && (In(o.child, !0), In(t.child, !0))), bn(
          e,
          t,
          a,
          r
        );
        break;
      default:
        bn(
          e,
          t,
          a,
          r
        );
    }
  }
  function zr(e, t, a, r, u) {
    for (u = u && ((t.subtreeFlags & 10256) !== 0 || !1), t = t.child; t !== null; ) {
      var o = e, h = t, p = a, S = r, M = h.flags;
      switch (h.tag) {
        case 0:
        case 11:
        case 15:
          zr(
            o,
            h,
            p,
            S,
            u
          ), Vl(8, h);
          break;
        case 23:
          break;
        case 22:
          var C = h.stateNode;
          h.memoizedState !== null ? C._visibility & 2 ? zr(
            o,
            h,
            p,
            S,
            u
          ) : Hl(
            o,
            h
          ) : (C._visibility |= 2, zr(
            o,
            h,
            p,
            S,
            u
          )), u && M & 2048 && jf(
            h.alternate,
            h
          );
          break;
        case 24:
          zr(
            o,
            h,
            p,
            S,
            u
          ), u && M & 2048 && Yf(h.alternate, h);
          break;
        default:
          zr(
            o,
            h,
            p,
            S,
            u
          );
      }
      t = t.sibling;
    }
  }
  function Hl(e, t) {
    if (t.subtreeFlags & 10256)
      for (t = t.child; t !== null; ) {
        var a = e, r = t, u = r.flags;
        switch (r.tag) {
          case 22:
            Hl(a, r), u & 2048 && jf(
              r.alternate,
              r
            );
            break;
          case 24:
            Hl(a, r), u & 2048 && Yf(r.alternate, r);
            break;
          default:
            Hl(a, r);
        }
        t = t.sibling;
      }
  }
  var $a = 8192;
  function La(e, t, a) {
    if (e.subtreeFlags & $a)
      for (e = e.child; e !== null; )
        vy(
          e,
          t,
          a
        ), e = e.sibling;
  }
  function vy(e, t, a) {
    switch (e.tag) {
      case 26:
        La(
          e,
          t,
          a
        ), e.flags & $a && (e.memoizedState !== null ? L2(
          a,
          Cn,
          e.memoizedState,
          e.memoizedProps
        ) : (e = e.stateNode, (t & 335544128) === t && Tv(a, e)));
        break;
      case 5:
        La(
          e,
          t,
          a
        ), e.flags & $a && (e = e.stateNode, (t & 335544128) === t && Tv(a, e));
        break;
      case 3:
      case 4:
        var r = Cn;
        Cn = Zl(e.stateNode.containerInfo), La(
          e,
          t,
          a
        ), Cn = r;
        break;
      case 22:
        e.memoizedState === null && (r = e.alternate, r !== null && r.memoizedState !== null ? (r = $a, $a = 16777216, La(
          e,
          t,
          a
        ), $a = r) : La(
          e,
          t,
          a
        ));
        break;
      case 30:
        if ((e.flags & $a) !== 0 && (r = e.memoizedProps.name, r != null && r !== "auto")) {
          var u = e.stateNode;
          u.paired = null, rn === null && (rn = /* @__PURE__ */ new Map()), rn.set(r, u);
        }
        La(
          e,
          t,
          a
        );
        break;
      default:
        La(
          e,
          t,
          a
        );
    }
  }
  function by(e) {
    var t = e.alternate;
    if (t !== null && (e = t.child, e !== null)) {
      t.child = null;
      do
        t = e.sibling, e.sibling = null, e = t;
      while (e !== null);
    }
  }
  function jl(e) {
    var t = e.deletions;
    if ((e.flags & 16) !== 0) {
      if (t !== null)
        for (var a = 0; a < t.length; a++) {
          var r = t[a];
          mt = r, Sy(
            r,
            e
          );
        }
      by(e);
    }
    if (e.subtreeFlags & 10256)
      for (e = e.child; e !== null; )
        wy(e), e = e.sibling;
  }
  function wy(e) {
    switch (e.tag) {
      case 0:
      case 11:
      case 15:
        jl(e), e.flags & 2048 && Bi(9, e, e.return);
        break;
      case 3:
        jl(e);
        break;
      case 12:
        jl(e);
        break;
      case 22:
        var t = e.stateNode;
        e.memoizedState !== null && t._visibility & 2 && (e.return === null || e.return.tag !== 13) ? (t._visibility &= -3, Hu(e)) : jl(e);
        break;
      default:
        jl(e);
    }
  }
  function Hu(e) {
    var t = e.deletions;
    if ((e.flags & 16) !== 0) {
      if (t !== null)
        for (var a = 0; a < t.length; a++) {
          var r = t[a];
          mt = r, Sy(
            r,
            e
          );
        }
      by(e);
    }
    for (e = e.child; e !== null; ) {
      switch (t = e, t.tag) {
        case 0:
        case 11:
        case 15:
          Bi(8, t, t.return), Hu(t);
          break;
        case 22:
          a = t.stateNode, a._visibility & 2 && (a._visibility &= -3, Hu(t));
          break;
        default:
          Hu(t);
      }
      e = e.sibling;
    }
  }
  function Sy(e, t) {
    for (; mt !== null; ) {
      var a = mt;
      switch (a.tag) {
        case 0:
        case 11:
        case 15:
          Bi(8, a, t);
          break;
        case 23:
        case 22:
          if (a.memoizedState !== null && a.memoizedState.cachePool !== null) {
            var r = a.memoizedState.cachePool.pool;
            r != null && r.refCount++;
          }
          break;
        case 24:
          zl(a.memoizedState.cache);
      }
      if (r = a.child, r !== null) r.return = a, mt = r;
      else
        e: for (a = e; mt !== null; ) {
          r = mt;
          var u = r.sibling, o = r.return;
          if (cy(r), r === a) {
            mt = null;
            break e;
          }
          if (u !== null) {
            u.return = o, mt = u;
            break e;
          }
          mt = o;
        }
    }
  }
  var R1 = {
    getCacheForType: function(e) {
      var t = St(at), a = t.data.get(e);
      return a === void 0 && (a = e(), t.data.set(e, a)), a;
    },
    cacheSignal: function() {
      return St(at).controller.signal;
    }
  }, C1 = typeof WeakMap == "function" ? WeakMap : Map, Ae = 0, Ve = null, ve = null, we = 0, Re = 0, ln = null, Hi = !1, Ar = !1, Ff = !1, vi = 0, Qe = 0, ji = 0, ka = 0, ju = 0, sn = 0, Mr = 0, Yl = null, Ft = null, Xf = !1, Yu = 0, _y = 0, Fu = 1 / 0, Xu = null, Yi = null, Xe = 0, Un = null, Ga = null, Pn = 0, If = 0, Kf = null, xy = null, Nr = null, Or = null, Rr = null, Fl = 0, Iu = null;
  function un() {
    return (Ae & 2) !== 0 && we !== 0 ? we & -we : B.T !== null ? ad() : zm();
  }
  function Ey() {
    if (sn === 0)
      if ((we & 536870912) === 0 || ge) {
        var e = qs;
        qs <<= 1, (qs & 3932160) === 0 && (qs = 262144), sn = e;
      } else sn = 536870912;
    return e = _t.current, e !== null && (e.flags |= 32), sn;
  }
  function Cr(e, t) {
    if (t != null) {
      var a = e.stateNode, r = a.ref;
      r === null && (r = a.ref = av(
        ui(e.memoizedProps, a)
      )), Or === null && (Or = []), Or.push(t.bind(null, r));
    }
  }
  function Xt(e, t, a) {
    (e === Ve && (Re === 2 || Re === 9) || e.cancelPendingCommit !== null) && (Dr(e, 0), Fi(
      e,
      we,
      sn,
      !1
    )), dl(e, a), ((Ae & 2) === 0 || e !== Ve) && (e === Ve && ((Ae & 2) === 0 && (ka |= a), Qe === 4 && Fi(
      e,
      we,
      sn,
      !1
    )), Jn(e));
  }
  function Ty(e, t, a) {
    if ((Ae & 6) !== 0) throw Error(s(327));
    var r = !a && (t & 127) === 0 && (t & e.expiredLanes) === 0 || fl(e, t), u = r ? $1(e, t) : Zf(e, t, !0), o = r;
    do {
      if (u === 0) {
        Ar && !r && Fi(e, t, 0, !1);
        break;
      } else {
        if (a = e.current.alternate, o && !D1(a)) {
          u = Zf(e, t, !1), o = !1;
          continue;
        }
        if (u === 2) {
          if (o = t, e.errorRecoveryDisabledLanes & o)
            var h = 0;
          else
            h = e.pendingLanes & -536870913, h = h !== 0 ? h : h & 536870912 ? 536870912 : 0;
          if (h !== 0) {
            t = h;
            e: {
              var p = e;
              u = Yl;
              var S = p.current.memoizedState.isDehydrated;
              if (S && (Dr(p, h).flags |= 256), h = Zf(
                p,
                h,
                !1
              ), h !== 2 && h !== 6) {
                if (Ff && !S) {
                  p.errorRecoveryDisabledLanes |= o, ka |= o, u = 4;
                  break e;
                }
                o = Ft, Ft = u, o !== null && (Ft === null ? Ft = o : Ft.push.apply(
                  Ft,
                  o
                ));
              }
              u = h;
            }
            if (o = !1, u !== 2) continue;
          }
        }
        if (u === 1) {
          Dr(e, 0), Fi(e, t, 0, !0);
          break;
        }
        e: {
          switch (r = e, o = u, o) {
            case 0:
            case 1:
              throw Error(s(345));
            case 4:
              if ((t & 4194048) !== t && (t & 62914560) !== t)
                break;
            case 6:
              Fi(
                r,
                t,
                sn,
                !Hi
              );
              break e;
            case 2:
              Ft = null;
              break;
            case 3:
            case 5:
              break;
            default:
              throw Error(s(329));
          }
          if ((t & 62914560) === t && (u = Yu + 300 - Jt(), 10 < u)) {
            if (Fi(
              r,
              t,
              sn,
              !Hi
            ), js(r, 0, !0) !== 0) break e;
            Pn = t, r.timeoutHandle = pd(
              zy.bind(
                null,
                r,
                a,
                Ft,
                Xu,
                Xf,
                t,
                sn,
                ka,
                Mr,
                Hi,
                o,
                "Throttled",
                -0,
                0
              ),
              u
            );
            break e;
          }
          zy(
            r,
            a,
            Ft,
            Xu,
            Xf,
            t,
            sn,
            ka,
            Mr,
            Hi,
            o,
            null,
            -0,
            0
          );
        }
      }
      break;
    } while (!0);
    Jn(e);
  }
  function zy(e, t, a, r, u, o, h, p, S, M, C, L, z, R) {
    e.timeoutHandle = -1;
    var K = t.subtreeFlags, W = (o & 335544064) === o;
    if (L = null, (W || K & 8192 || (K & 16785408) === 16785408) && (L = {
      stylesheets: null,
      count: 0,
      imgCount: 0,
      imgBytes: 0,
      suspenseyImages: [],
      waitingForImages: !0,
      waitingForViewTransition: !1,
      unsuspend: Hn
    }, rn = null, vy(
      t,
      o,
      L
    ), W && (K = L, W = e.containerInfo, W = (W.nodeType === 9 ? W : W.ownerDocument).__reactViewTransition, W != null && (K.count++, K.waitingForViewTransition = !0, K = Wl.bind(K), W.finished.then(K, K))), K = (o & 62914560) === o ? Yu - Jt() : (o & 4194048) === o ? _y - Jt() : 0, K = k2(
      L,
      K
    ), K !== null)) {
      Pn = o, e.cancelPendingCommit = K(
        Uy.bind(
          null,
          e,
          t,
          o,
          a,
          r,
          u,
          h,
          p,
          S,
          M,
          C,
          L,
          null,
          z,
          R
        )
      ), Fi(e, o, h, !M);
      return;
    }
    Uy(
      e,
      t,
      o,
      a,
      r,
      u,
      h,
      p,
      S,
      M,
      C,
      L
    );
  }
  function D1(e) {
    for (var t = e; ; ) {
      var a = t.tag;
      if ((a === 0 || a === 11 || a === 15) && t.flags & 16384 && (a = t.updateQueue, a !== null && (a = a.stores, a !== null)))
        for (var r = 0; r < a.length; r++) {
          var u = a[r], o = u.getSnapshot;
          u = u.value;
          try {
            if (!nn(o(), u)) return !1;
          } catch {
            return !1;
          }
        }
      if (a = t.child, t.subtreeFlags & 16384 && a !== null)
        a.return = t, t = a;
      else {
        if (t === e) break;
        for (; t.sibling === null; ) {
          if (t.return === null || t.return === e) return !0;
          t = t.return;
        }
        t.sibling.return = t.return, t = t.sibling;
      }
    }
    return !0;
  }
  function Fi(e, t, a, r) {
    t = Sm(e, t), t &= ~ju, t &= ~ka, e.suspendedLanes |= t, e.pingedLanes &= ~t, r && (e.warmLanes |= t), r = e.expirationTimes;
    for (var u = t; 0 < u; ) {
      var o = 31 - en(u), h = 1 << o;
      r[o] = -1, u &= ~h;
    }
    a !== 0 && xm(e, a, t);
  }
  function Ku() {
    return (Ae & 6) === 0 ? (Xl(0), !1) : !0;
  }
  function Qf() {
    if (ve !== null) {
      if (Re === 0)
        var e = ve.return;
      else
        e = ve, di = Ta = null, nf(e), br = null, Nl = 0, e = ve;
      for (; e !== null; )
        Qg(e.alternate, e), e = e.return;
      ve = null;
    }
  }
  function Dr(e, t) {
    var a = e.timeoutHandle;
    return a !== -1 && (e.timeoutHandle = -1, i2(a)), a = e.cancelPendingCommit, a !== null && (e.cancelPendingCommit = null, a()), Pn = 0, Qf(), Ve = e, ve = a = ci(e.current, null), we = t, Re = 0, ln = null, Hi = !1, Ar = fl(e, t), Ff = !1, Mr = sn = ju = ka = ji = Qe = 0, Ft = Yl = null, Xf = !1, vi = Sm(e, t), nu(), a;
  }
  function Ay(e, t) {
    he = null, B.H = Au, t === vr || t === hu ? (t = Up(), Re = 3) : t === jc ? (t = Up(), Re = 4) : Re = t === vf ? 8 : t !== null && typeof t == "object" && typeof t.then == "function" ? 6 : 1, ln = t, ve === null && (Qe = 1, Mu(
      e,
      pn(t, e.current)
    ));
  }
  function My() {
    var e = _t.current;
    return e === null ? !0 : (we & 4194048) === we ? Mt === null : (we & 62914560) === we || (we & 536870912) !== 0 ? e === Mt : !1;
  }
  function Ny() {
    var e = B.H;
    return B.H = Au, e === null ? Au : e;
  }
  function Oy() {
    var e = B.A;
    return B.A = R1, e;
  }
  function Qu() {
    Qe = 4, Hi || (we & 4194048) !== we && _t.current !== null || (Ar = !0), (ji & 134217727) === 0 && (ka & 134217727) === 0 || Ve === null || Fi(
      Ve,
      we,
      sn,
      !1
    );
  }
  function Zf(e, t, a) {
    var r = Ae;
    Ae |= 2;
    var u = Ny(), o = Oy();
    (Ve !== e || we !== t) && (Xu = null, Dr(e, t)), t = !1;
    var h = Qe;
    e: do
      try {
        if (Re !== 0 && ve !== null) {
          var p = ve, S = ln;
          switch (Re) {
            case 8:
              Qf(), h = 6;
              break e;
            case 3:
            case 2:
            case 9:
            case 6:
              _t.current === null && (t = !0);
              var M = Re;
              if (Re = 0, ln = null, Ur(e, p, S, M), a && Ar) {
                h = 0;
                break e;
              }
              break;
            default:
              M = Re, Re = 0, ln = null, Ur(e, p, S, M);
          }
        }
        U1(), h = Qe;
        break;
      } catch (C) {
        Ay(e, C);
      }
    while (!0);
    return t && e.shellSuspendCounter++, di = Ta = null, Ae = r, B.H = u, B.A = o, ve === null && (Ve = null, we = 0, nu()), h;
  }
  function U1() {
    for (; ve !== null; ) Ry(ve);
  }
  function $1(e, t) {
    var a = Ae;
    Ae |= 2;
    var r = Ny(), u = Oy();
    Ve !== e || we !== t ? (Xu = null, Fu = Jt() + 500, Dr(e, t)) : Ar = fl(
      e,
      t
    );
    e: do
      try {
        if (Re !== 0 && ve !== null) {
          t = ve;
          var o = ln;
          t: switch (Re) {
            case 1:
              Re = 0, ln = null, Ur(e, t, o, 1);
              break;
            case 2:
            case 9:
              if (Cp(o)) {
                Re = 0, ln = null, Cy(t);
                break;
              }
              t = function() {
                Re !== 2 && Re !== 9 || Ve !== e || (Re = 7), Jn(e);
              }, o.then(t, t);
              break e;
            case 3:
              Re = 7;
              break e;
            case 4:
              Re = 5;
              break e;
            case 7:
              Cp(o) ? (Re = 0, ln = null, Cy(t)) : (Re = 0, ln = null, Ur(e, t, o, 7));
              break;
            case 5:
              var h = null;
              switch (ve.tag) {
                case 26:
                  h = ve.memoizedState;
                case 5:
                case 27:
                  var p = ve;
                  if (h ? xv(h) : p.stateNode.complete) {
                    Re = 0, ln = null;
                    var S = p.sibling;
                    if (S !== null) ve = S;
                    else {
                      var M = p.return;
                      M !== null ? (ve = M, Zu(M)) : ve = null;
                    }
                    break t;
                  }
              }
              Re = 0, ln = null, Ur(e, t, o, 5);
              break;
            case 6:
              Re = 0, ln = null, Ur(e, t, o, 6);
              break;
            case 8:
              Qf(), Qe = 6;
              break e;
            default:
              throw Error(s(462));
          }
        }
        L1();
        break;
      } catch (C) {
        Ay(e, C);
      }
    while (!0);
    return di = Ta = null, B.H = r, B.A = u, Ae = a, ve !== null ? 0 : (Ve = null, we = 0, nu(), Qe);
  }
  function L1() {
    for (; ve !== null && !Ww(); )
      Ry(ve);
  }
  function Ry(e) {
    var t = Ig(e.alternate, e, vi);
    e.memoizedProps = e.pendingProps, t === null ? Zu(e) : ve = t;
  }
  function Cy(e) {
    var t = e, a = t.alternate;
    switch (t.tag) {
      case 15:
      case 0:
        t = Bg(
          a,
          t,
          t.pendingProps,
          t.type,
          void 0,
          we
        );
        break;
      case 11:
        t = Bg(
          a,
          t,
          t.pendingProps,
          t.type.render,
          t.ref,
          we
        );
        break;
      case 5:
        nf(t);
        var r = t;
        r === dt && (ge ? (uu(r), r.tag === 5 && r.stateNode != null && (qe = r.stateNode)) : (uu(r), ge = !0));
      default:
        Qg(a, t), t = ve = Sp(t, vi), t = Ig(a, t, vi);
    }
    e.memoizedProps = e.pendingProps, t === null ? Zu(e) : ve = t;
  }
  function Ur(e, t, a, r) {
    di = Ta = null, nf(t), br = null, Nl = 0;
    var u = t.return;
    try {
      if (x1(
        e,
        u,
        t,
        a,
        we
      )) {
        Qe = 1, Mu(
          e,
          pn(a, e.current)
        ), ve = null;
        return;
      }
    } catch (o) {
      if (u !== null) throw ve = u, o;
      Qe = 1, Mu(
        e,
        pn(a, e.current)
      ), ve = null;
      return;
    }
    t.flags & 32768 ? (ge || r === 1 ? e = !0 : Ar || (we & 536870912) !== 0 ? e = !1 : (Hi = e = !0, (r === 2 || r === 9 || r === 3 || r === 6) && (r = _t.current, r !== null && r.tag === 13 && (r.flags |= 16384))), Dy(t, e)) : Zu(t);
  }
  function Zu(e) {
    var t = e;
    do {
      if ((t.flags & 32768) !== 0) {
        Dy(
          t,
          Hi
        );
        return;
      }
      e = t.return;
      var a = A1(
        t.alternate,
        t,
        vi
      );
      if (a !== null) {
        ve = a;
        return;
      }
      if (t = t.sibling, t !== null) {
        ve = t;
        return;
      }
      ve = t = e;
    } while (t !== null);
    Qe === 0 && (Qe = 5);
  }
  function Dy(e, t) {
    do {
      var a = M1(e.alternate, e);
      if (a !== null) {
        a.flags &= 32767, ve = a;
        return;
      }
      if (a = e.return, a !== null && (a.flags |= 32768, a.subtreeFlags = 0, a.deletions = null), !t && (e = e.sibling, e !== null)) {
        ve = e;
        return;
      }
      ve = e = a;
    } while (e !== null);
    Qe = 6, ve = null;
  }
  function Uy(e, t, a, r, u, o, h, p, S, M, C, L) {
    e.cancelPendingCommit = null;
    do
      Pu();
    while (Xe !== 0);
    if ((Ae & 6) !== 0) throw Error(s(327));
    if (t !== null) {
      if (t === e.current) throw Error(s(177));
      e === Ve && (ve = Ve = null, we = 0), Ga = t, Un = e, Pn = a, Kf = u, xy = r, k1(
        e,
        t,
        a,
        h,
        p,
        S,
        L
      );
    }
  }
  function k1(e, t, a, r, u, o, h) {
    var p = t.lanes | t.childLanes;
    if (If = p, p |= Oc, oS(
      e,
      a,
      p,
      r,
      u,
      o
    ), Or = null, (a & 335544064) === a ? (Rr = f1(e), r = 10262) : (Rr = null, r = 10256), (t.subtreeFlags & r) !== 0 || (t.flags & r) !== 0 ? (e.callbackNode = null, e.callbackPriority = 0, j1(Vs, function() {
      return ed(), null;
    })) : (e.callbackNode = null, e.callbackPriority = 0), Lu = !1, r = (t.flags & 13878) !== 0, (t.subtreeFlags & 13878) !== 0 || r) {
      r = B.T, B.T = null, u = ee.p, ee.p = 2, o = Ae, Ae |= 4;
      try {
        N1(e, t, a);
      } finally {
        Ae = o, ee.p = u, B.T = r;
      }
    }
    Xe = 1, Lu ? Nr = o2(
      h,
      e.containerInfo,
      Rr,
      Pf,
      Jf,
      V1,
      Wf,
      ed,
      G1
    ) : (Pf(), Jf(), Wf());
  }
  function G1(e) {
    if (Xe !== 0) {
      var t = Un.onRecoverableError;
      t(e, { componentStack: null });
    }
  }
  function V1() {
    Xe === 3 && (Xe = 0, gy(Ga, Un), Xe = 4);
  }
  function Pf() {
    if (Xe === 1) {
      Xe = 0;
      var e = Un, t = Ga, a = Pn, r = (t.flags & 13878) !== 0;
      if ((t.subtreeFlags & 13878) !== 0 || r) {
        r = B.T, B.T = null;
        var u = ee.p;
        ee.p = 2;
        var o = Ae;
        Ae |= 4;
        try {
          ql = Vu = !1, my(t, e, a), a = dd;
          var h = fp(e.containerInfo), p = a.focusedElem, S = a.selectionRange;
          if (h !== p && p && p.ownerDocument && cp(
            p.ownerDocument.documentElement,
            p
          )) {
            if (S !== null && Tc(p)) {
              var M = S.start, C = S.end;
              if (C === void 0 && (C = M), "selectionStart" in p)
                p.selectionStart = M, p.selectionEnd = Math.min(
                  C,
                  p.value.length
                );
              else {
                var L = p.ownerDocument || document, z = L && L.defaultView || window;
                if (z.getSelection) {
                  var R = z.getSelection(), K = p.textContent.length, W = Math.min(S.start, K), me = S.end === void 0 ? W : Math.min(S.end, K);
                  !R.extend && W > me && (h = me, me = W, W = h);
                  var A = op(
                    p,
                    W
                  ), _ = op(
                    p,
                    me
                  );
                  if (A && _ && (R.rangeCount !== 1 || R.anchorNode !== A.node || R.anchorOffset !== A.offset || R.focusNode !== _.node || R.focusOffset !== _.offset)) {
                    var N = L.createRange();
                    N.setStart(A.node, A.offset), R.removeAllRanges(), W > me ? (R.addRange(N), R.extend(_.node, _.offset)) : (N.setEnd(_.node, _.offset), R.addRange(N));
                  }
                }
              }
            }
            for (L = [], R = p; R = R.parentNode; )
              R.nodeType === 1 && L.push({
                element: R,
                left: R.scrollLeft,
                top: R.scrollTop
              });
            for (typeof p.focus == "function" && p.focus(), p = 0; p < L.length; p++) {
              var $ = L[p];
              $.element.scrollLeft = $.left, $.element.scrollTop = $.top;
            }
          }
          Hr = !!fd, dd = fd = null;
        } finally {
          Ae = o, ee.p = u, B.T = r;
        }
      }
      e.current = t, Xe = 2;
    }
  }
  function Jf() {
    if (Xe === 2) {
      Xe = 0;
      var e = Un, t = Ga, a = (t.flags & 8772) !== 0;
      if ((t.subtreeFlags & 8772) !== 0 || a) {
        a = B.T, B.T = null;
        var r = ee.p;
        ee.p = 2;
        var u = Ae;
        Ae |= 4;
        try {
          uy(e, t.alternate, t);
        } finally {
          Ae = u, ee.p = r, B.T = a;
        }
      }
      Xe = 3;
    }
  }
  function Wf() {
    if (Xe === 4 || Xe === 3) {
      Xe = 0;
      var e = Nr;
      Nr = null, eS();
      var t = Un, a = Ga, r = Pn, u = xy, o = (r & 335544064) === r ? 10262 : 10256;
      if ((a.subtreeFlags & o) !== 0 || (a.flags & o) !== 0 ? Xe = 5 : (Xe = 0, Ga = Un = null, $y(t, t.pendingLanes)), o = t.pendingLanes, o === 0 && (Yi = null), sc(r), a = a.stateNode, Wt && typeof Wt.onCommitFiberRoot == "function")
        try {
          Wt.onCommitFiberRoot(
            cl,
            a,
            void 0,
            (a.current.flags & 128) === 128
          );
        } catch {
        }
      if (u !== null) {
        a = B.T, o = ee.p, ee.p = 2, B.T = null;
        try {
          for (var h = t.onRecoverableError, p = 0; p < u.length; p++) {
            var S = u[p];
            h(S.value, {
              componentStack: S.stack
            });
          }
        } finally {
          B.T = a, ee.p = o;
        }
      }
      if (u = Or, h = Rr, Rr = null, u !== null && (Or = null, h === null && (h = []), e !== null))
        for (S = 0; S < u.length; S++)
          a = (0, u[S])(
            h
          ), a !== void 0 && e.finished.finally(a);
      (Pn & 3) !== 0 && Pu(), Jn(t), o = t.pendingLanes, (r & 261930) !== 0 && (o & 42) !== 0 ? t === Iu ? Fl++ : (Fl = 0, Iu = t) : (Fl = 0, Iu = null), Xl(0);
    }
  }
  function $y(e, t) {
    (e.pooledCacheLanes &= t) === 0 && (t = e.pooledCache, t != null && (e.pooledCache = null, zl(t)));
  }
  function Pu() {
    return Nr !== null && (Nr.skipTransition(), Nr = null), Pf(), Jf(), Wf(), ed();
  }
  function ed() {
    if (Xe !== 5) return !1;
    var e = Un, t = If;
    If = 0;
    var a = sc(Pn), r = B.T, u = ee.p;
    try {
      ee.p = 32 > a ? 32 : a, B.T = null, a = Kf, Kf = null;
      var o = Un, h = Pn;
      if (Xe = 0, Ga = Un = null, Pn = 0, (Ae & 6) !== 0) throw Error(s(331));
      var p = Ae;
      if (Ae |= 4, wy(o.current), yy(
        o,
        o.current,
        h,
        a
      ), Ae = p, Xl(0, !1), Wt && typeof Wt.onPostCommitFiberRoot == "function")
        try {
          Wt.onPostCommitFiberRoot(cl, o);
        } catch {
        }
      return !0;
    } finally {
      ee.p = u, B.T = r, $y(e, t);
    }
  }
  function Ly(e, t, a) {
    t = pn(a, t), t = yf(e.stateNode, t, 2), e = Li(e, t, 2), e !== null && (dl(e, 2), Jn(e));
  }
  function Ce(e, t, a) {
    if (e.tag === 3)
      Ly(e, e, a);
    else
      for (; t !== null; ) {
        if (t.tag === 3) {
          Ly(
            t,
            e,
            a
          );
          break;
        } else if (t.tag === 1) {
          var r = t.stateNode;
          if (typeof t.type.getDerivedStateFromError == "function" || typeof r.componentDidCatch == "function" && (Yi === null || !Yi.has(r))) {
            e = pn(a, e), a = Cg(2), r = Li(t, a, 2), r !== null && (Dg(
              a,
              r,
              t,
              e
            ), dl(r, 2), Jn(r));
            break;
          }
        }
        t = t.return;
      }
  }
  function td(e, t, a) {
    var r = e.pingCache;
    if (r === null) {
      r = e.pingCache = new C1();
      var u = /* @__PURE__ */ new Set();
      r.set(t, u);
    } else
      u = r.get(t), u === void 0 && (u = /* @__PURE__ */ new Set(), r.set(t, u));
    u.has(a) || (Ff = !0, u.add(a), e = B1.bind(null, e, t, a), t.then(e, e));
  }
  function B1(e, t, a) {
    var r = e.pingCache;
    r !== null && r.delete(t), e.pingedLanes |= e.suspendedLanes & a, e.warmLanes &= ~a, Ve === e && (we & a) === a && ((Qe === 4 || Qe === 3 && (we & 62914560) === we && 300 > Jt() - Yu) && (Ae & 2) === 0 ? Dr(e, 0) : ju |= a, Mr === we && (Mr = 0)), Jn(e);
  }
  function ky(e, t) {
    t === 0 && (t = _m()), e = _a(e, t), e !== null && (dl(e, t), Jn(e));
  }
  function q1(e) {
    var t = e.memoizedState, a = 0;
    t !== null && (a = t.retryLane), ky(e, a);
  }
  function H1(e, t) {
    var a = 0;
    switch (e.tag) {
      case 31:
      case 13:
        var r = e.stateNode, u = e.memoizedState;
        u !== null && (a = u.retryLane);
        break;
      case 19:
        r = e.stateNode;
        break;
      case 22:
        r = e.stateNode._retryCache;
        break;
      default:
        throw Error(s(314));
    }
    r !== null && r.delete(t), ky(e, a);
  }
  function j1(e, t) {
    return ic(e, t);
  }
  var $r = null, Lr = null, nd = !1, Ju = !1, id = !1, Xi = 0;
  function Jn(e) {
    e !== Lr && e.next === null && (Lr === null ? $r = Lr = e : Lr = Lr.next = e), Ju = !0, nd || (nd = !0, F1());
  }
  function Xl(e, t) {
    if (!id && Ju) {
      id = !0;
      do
        for (var a = !1, r = $r; r !== null; ) {
          if (e !== 0) {
            var u = r.pendingLanes;
            if (u === 0) var o = 0;
            else {
              var h = r.suspendedLanes, p = r.pingedLanes;
              o = (1 << 31 - en(42 | e) + 1) - 1, o &= u & ~(h & ~p), o = o & 201326741 ? o & 201326741 | 1 : o ? o | 2 : 0;
            }
            o !== 0 && (a = !0, qy(r, o));
          } else
            o = we, o = js(
              r,
              r === Ve ? o : 0,
              r.cancelPendingCommit !== null || r.timeoutHandle !== -1
            ), (o & 3) === 0 || fl(r, o) || (a = !0, qy(r, o));
          r = r.next;
        }
      while (a);
      id = !1;
    }
  }
  function Y1() {
    Gy();
  }
  function Gy() {
    Ju = nd = !1;
    var e = 0;
    Xi !== 0 && n2() && (e = Xi);
    for (var t = Jt(), a = null, r = $r; r !== null; ) {
      var u = r.next, o = Vy(r, t);
      o === 0 ? (r.next = null, a === null ? $r = u : a.next = u, u === null && (Lr = a)) : (a = r, (e !== 0 || (o & 3) !== 0) && (Ju = !0)), r = u;
    }
    Xe !== 0 && Xe !== 5 || Xl(e), Xi !== 0 && (Xi = 0);
  }
  function Vy(e, t) {
    for (var a = e.suspendedLanes, r = e.pingedLanes, u = e.expirationTimes, o = e.pendingLanes & -62914561; 0 < o; ) {
      var h = 31 - en(o), p = 1 << h, S = u[h];
      S === -1 ? ((p & a) === 0 || (p & r) !== 0) && (u[h] = uS(p, t)) : S <= t && (e.expiredLanes |= p), o &= ~p;
    }
    if (t = Ve, a = we, a = js(
      e,
      e === t ? a : 0,
      e.cancelPendingCommit !== null || e.timeoutHandle !== -1
    ), r = e.callbackNode, a === 0 || e === t && (Re === 2 || Re === 9) || e.cancelPendingCommit !== null)
      return r !== null && r !== null && ac(r), e.callbackNode = null, e.callbackPriority = 0;
    if ((a & 3) === 0 || fl(e, a)) {
      if (t = a & -a, t === e.callbackPriority) return t;
      switch (r !== null && ac(r), sc(a)) {
        case 2:
        case 8:
          a = bm;
          break;
        case 32:
          a = Vs;
          break;
        case 268435456:
          a = wm;
          break;
        default:
          a = Vs;
      }
      return r = By.bind(null, e), a = ic(a, r), e.callbackPriority = t, e.callbackNode = a, t;
    }
    return r !== null && r !== null && ac(r), e.callbackPriority = 2, e.callbackNode = null, 2;
  }
  function By(e, t) {
    if (Xe !== 0 && Xe !== 5)
      return e.callbackNode = null, e.callbackPriority = 0, null;
    var a = e.callbackNode;
    if (Pu() && e.callbackNode !== a)
      return null;
    var r = we;
    return r = js(
      e,
      e === Ve ? r : 0,
      e.cancelPendingCommit !== null || e.timeoutHandle !== -1
    ), r === 0 ? null : (Ty(e, r, t), Vy(e, Jt()), e.callbackNode != null && e.callbackNode === a ? By.bind(null, e) : null);
  }
  function qy(e, t) {
    if (Pu()) return null;
    Ty(e, t, !0);
  }
  function F1() {
    a2(function() {
      (Ae & 6) !== 0 ? ic(
        vm,
        Y1
      ) : Gy();
    });
  }
  function ad() {
    if (Xi === 0) {
      var e = Ma;
      e === 0 && (e = Bs, Bs <<= 1, (Bs & 261888) === 0 && (Bs = 256)), Xi = e;
    }
    return Xi;
  }
  function Hy(e) {
    return e == null || typeof e == "symbol" || typeof e == "boolean" ? null : typeof e == "function" ? e : Ks(e);
  }
  function X1(e, t, a, r, u) {
    if (t === "submit" && a && a.stateNode === u) {
      var o = Hy(
        (u[qt] || null).action
      ), h = r.submitter;
      h && (t = (t = h[qt] || null) ? Hy(t.formAction) : h.getAttribute("formAction"), t !== null && (o = t, h = null));
      var p = new Js(
        "action",
        "action",
        null,
        r,
        u
      );
      e.push({
        event: p,
        listeners: [
          {
            instance: null,
            listener: function() {
              if (r.defaultPrevented) {
                if (Xi !== 0) {
                  var S = new FormData(u, h);
                  df(
                    a,
                    {
                      pending: !0,
                      data: S,
                      method: u.method,
                      action: o
                    },
                    null,
                    S
                  );
                }
              } else
                typeof o == "function" && (p.preventDefault(), S = new FormData(u, h), df(
                  a,
                  {
                    pending: !0,
                    data: S,
                    method: u.method,
                    action: o
                  },
                  o,
                  S
                ));
            },
            currentTarget: u
          }
        ]
      });
    }
  }
  for (var rd = 0; rd < Nc.length; rd++) {
    var ld = Nc[rd], I1 = ld.toLowerCase(), K1 = ld[0].toUpperCase() + ld.slice(1);
    On(
      I1,
      "on" + K1
    );
  }
  On(mp, "onAnimationEnd"), On(pp, "onAnimationIteration"), On(gp, "onAnimationStart"), On("dblclick", "onDoubleClick"), On("focusin", "onFocus"), On("focusout", "onBlur"), On(i1, "onTransitionRun"), On(a1, "onTransitionStart"), On(r1, "onTransitionCancel"), On(yp, "onTransitionEnd"), ar("onMouseEnter", ["mouseout", "mouseover"]), ar("onMouseLeave", ["mouseout", "mouseover"]), ar("onPointerEnter", ["pointerout", "pointerover"]), ar("onPointerLeave", ["pointerout", "pointerover"]), ba(
    "onChange",
    "change click focusin focusout input keydown keyup selectionchange".split(" ")
  ), ba(
    "onSelect",
    "focusout contextmenu dragend focusin keydown keyup mousedown mouseup selectionchange".split(
      " "
    )
  ), ba("onBeforeInput", [
    "compositionend",
    "keypress",
    "textInput",
    "paste"
  ]), ba(
    "onCompositionEnd",
    "compositionend focusout keydown keypress keyup mousedown".split(" ")
  ), ba(
    "onCompositionStart",
    "compositionstart focusout keydown keypress keyup mousedown".split(" ")
  ), ba(
    "onCompositionUpdate",
    "compositionupdate focusout keydown keypress keyup mousedown".split(" ")
  );
  var Il = "abort canplay canplaythrough durationchange emptied encrypted ended error loadeddata loadedmetadata loadstart pause play playing progress ratechange resize seeked seeking stalled suspend timeupdate volumechange waiting".split(
    " "
  ), Q1 = new Set(
    "beforetoggle cancel close invalid load scroll scrollend toggle".split(" ").concat(Il)
  );
  function jy(e, t) {
    t = (t & 4) !== 0;
    for (var a = 0; a < e.length; a++) {
      var r = e[a], u = r.event;
      r = r.listeners;
      e: {
        var o = void 0;
        if (t)
          for (var h = r.length - 1; 0 <= h; h--) {
            var p = r[h], S = p.instance, M = p.currentTarget;
            if (p = p.listener, S !== o && u.isPropagationStopped())
              break e;
            o = p, u.currentTarget = M;
            try {
              o(u);
            } catch (C) {
              tu(C);
            }
            u.currentTarget = null, o = S;
          }
        else
          for (h = 0; h < r.length; h++) {
            if (p = r[h], S = p.instance, M = p.currentTarget, p = p.listener, S !== o && u.isPropagationStopped())
              break e;
            o = p, u.currentTarget = M;
            try {
              o(u);
            } catch (C) {
              tu(C);
            }
            u.currentTarget = null, o = S;
          }
      }
    }
  }
  function be(e, t) {
    var a = t[Mm];
    a === void 0 && (a = t[Mm] = /* @__PURE__ */ new Set());
    var r = e + "__bubble";
    a.has(r) || (Yy(t, e, 2, !1), a.add(r));
  }
  function sd(e, t, a) {
    var r = 0;
    t && (r |= 4), Yy(
      a,
      e,
      r,
      t
    );
  }
  var Wu = "_reactListening" + Math.random().toString(36).slice(2);
  function ud(e) {
    if (!e[Wu]) {
      e[Wu] = !0, Rm.forEach(function(a) {
        a !== "selectionchange" && (Q1.has(a) || sd(a, !1, e), sd(a, !0, e));
      });
      var t = e.nodeType === 9 ? e : e.ownerDocument;
      t === null || t[Wu] || (t[Wu] = !0, sd("selectionchange", !1, t));
    }
  }
  function Yy(e, t, a, r) {
    switch (Dv(t)) {
      case 2:
        var u = q2;
        break;
      case 8:
        u = H2;
        break;
      default:
        u = Md;
    }
    a = u.bind(
      null,
      t,
      a,
      e
    ), u = void 0, !pc || t !== "touchstart" && t !== "touchmove" && t !== "wheel" || (u = !0), r ? u !== void 0 ? e.addEventListener(t, a, {
      capture: !0,
      passive: u
    }) : e.addEventListener(t, a, !0) : u !== void 0 ? e.addEventListener(t, a, {
      passive: u
    }) : e.addEventListener(t, a, !1);
  }
  function od(e, t, a, r, u) {
    var o = r;
    if ((t & 1) === 0 && (t & 2) === 0 && r !== null)
      e: for (; ; ) {
        if (r === null) return;
        var h = r.tag;
        if (h === 3 || h === 4) {
          var p = r.stateNode.containerInfo;
          if (p === u) break;
          if (h === 4)
            for (h = r.return; h !== null; ) {
              var S = h.tag;
              if ((S === 3 || S === 4) && h.stateNode.containerInfo === u)
                return;
              h = h.return;
            }
          for (; p !== null; ) {
            if (h = va(p), h === null) return;
            if (S = h.tag, S === 5 || S === 6 || S === 26 || S === 27) {
              r = o = h;
              continue e;
            }
            p = p.parentNode;
          }
        }
        r = r.return;
      }
    Ym(function() {
      var M = o, C = hc(a), L = [];
      e: {
        var z = vp.get(e);
        if (z !== void 0) {
          var R = Js, K = e;
          switch (e) {
            case "keypress":
              if (Zs(a) === 0) break e;
            case "keydown":
            case "keyup":
              R = DS;
              break;
            case "focusin":
              K = "focus", R = bc;
              break;
            case "focusout":
              K = "blur", R = bc;
              break;
            case "beforeblur":
            case "afterblur":
              R = bc;
              break;
            case "click":
              if (a.button === 2) break e;
            case "auxclick":
            case "dblclick":
            case "mousedown":
            case "mousemove":
            case "mouseup":
            case "mouseout":
            case "mouseover":
            case "contextmenu":
              R = Im;
              break;
            case "drag":
            case "dragend":
            case "dragenter":
            case "dragexit":
            case "dragleave":
            case "dragover":
            case "dragstart":
            case "drop":
              R = SS;
              break;
            case "touchcancel":
            case "touchend":
            case "touchmove":
            case "touchstart":
              R = GS;
              break;
            case mp:
            case pp:
            case gp:
              R = ES;
              break;
            case yp:
              R = BS;
              break;
            case "scroll":
            case "scrollend":
              R = bS;
              break;
            case "wheel":
              R = HS;
              break;
            case "copy":
            case "cut":
            case "paste":
              R = zS;
              break;
            case "gotpointercapture":
            case "lostpointercapture":
            case "pointercancel":
            case "pointerdown":
            case "pointermove":
            case "pointerout":
            case "pointerover":
            case "pointerup":
              R = Qm;
              break;
            case "submit":
              R = LS;
              break;
            case "toggle":
            case "beforetoggle":
              R = YS;
          }
          var W = (t & 4) !== 0, me = !W && (e === "scroll" || e === "scrollend"), A = W ? z !== null ? z + "Capture" : null : z;
          W = [];
          for (var _ = M, N; _ !== null; ) {
            var $ = _;
            if (N = $.stateNode, $ = $.tag, $ !== 5 && $ !== 26 && $ !== 27 || N === null || A === null || ($ = pl(_, A), $ != null && W.push(
              Kl(_, $, N)
            )), me) break;
            _ = _.return;
          }
          0 < W.length && (z = new R(
            z,
            K,
            null,
            a,
            C
          ), L.push({ event: z, listeners: W }));
        }
      }
      if ((t & 7) === 0) {
        e: {
          if (R = e === "mouseover" || e === "pointerover", z = e === "mouseout" || e === "pointerout", R && a !== dc && (K = a.relatedTarget || a.fromElement) && (va(K) || K[tr]))
            break e;
          (z || R) && (K = C.window === C ? C : (R = C.ownerDocument) ? R.defaultView || R.parentWindow : window, z ? (R = a.relatedTarget || a.toElement, z = M, R = R ? va(R) : null, R !== null && (me = f(R), W = R.tag, R !== me || W !== 5 && W !== 27 && W !== 6) && (R = null)) : (z = null, R = M), z !== R && (W = Im, $ = "onMouseLeave", A = "onMouseEnter", _ = "mouse", (e === "pointerout" || e === "pointerover") && (W = Qm, $ = "onPointerLeave", A = "onPointerEnter", _ = "pointer"), me = z == null ? K : ml(z), N = R == null ? K : ml(R), K = new W(
            $,
            _ + "leave",
            z,
            a,
            C
          ), K.target = me, K.relatedTarget = N, $ = null, va(C) === M && (W = new W(
            A,
            _ + "enter",
            R,
            a,
            C
          ), W.target = N, W.relatedTarget = me, $ = W), me = $, W = z && R ? Me(
            z,
            R,
            Z1
          ) : null, z !== null && Fy(
            L,
            K,
            z,
            W,
            !1
          ), R !== null && me !== null && Fy(
            L,
            me,
            R,
            W,
            !0
          )));
        }
        e: {
          if (z = M ? ml(M) : window, R = z.nodeName && z.nodeName.toLowerCase(), R === "select" || R === "input" && z.type === "file")
            var J = ip;
          else if (tp(z))
            if (ap)
              J = e1;
            else {
              J = JS;
              var Se = PS;
            }
          else
            R = z.nodeName, !R || R.toLowerCase() !== "input" || z.type !== "checkbox" && z.type !== "radio" ? M && fc(M.elementType) && (J = ip) : J = WS;
          if (J && (J = J(e, M))) {
            np(
              L,
              J,
              a,
              C
            );
            break e;
          }
          Se && Se(e, z, M);
        }
        switch (Se = M ? ml(M) : window, e) {
          case "focusin":
            (tp(Se) || Se.contentEditable === "true") && (cr = Se, zc = M, xl = null);
            break;
          case "focusout":
            xl = zc = cr = null;
            break;
          case "mousedown":
            Ac = !0;
            break;
          case "contextmenu":
          case "mouseup":
          case "dragend":
            Ac = !1, dp(L, a, C);
            break;
          case "selectionchange":
            if (n1) break;
          case "keydown":
          case "keyup":
            dp(L, a, C);
        }
        var ae;
        if (Sc)
          e: {
            switch (e) {
              case "compositionstart":
                var oe = "onCompositionStart";
                break e;
              case "compositionend":
                oe = "onCompositionEnd";
                break e;
              case "compositionupdate":
                oe = "onCompositionUpdate";
                break e;
            }
            oe = void 0;
          }
        else
          or ? Wm(e, a) && (oe = "onCompositionEnd") : e === "keydown" && a.keyCode === 229 && (oe = "onCompositionStart");
        oe && (Zm && a.locale !== "ko" && (or || oe !== "onCompositionStart" ? oe === "onCompositionEnd" && or && (ae = Fm()) : (Ai = C, gc = "value" in Ai ? Ai.value : Ai.textContent, or = !0)), Se = eo(M, oe), 0 < Se.length && (oe = new Km(
          oe,
          e,
          null,
          a,
          C
        ), L.push({ event: oe, listeners: Se }), ae ? oe.data = ae : (ae = ep(a), ae !== null && (oe.data = ae)))), (ae = XS ? IS(e, a) : KS(e, a)) && (oe = eo(M, "onBeforeInput"), 0 < oe.length && (Se = new Km(
          "onBeforeInput",
          "beforeinput",
          null,
          a,
          C
        ), L.push({
          event: Se,
          listeners: oe
        }), Se.data = ae)), X1(
          L,
          e,
          M,
          a,
          C
        );
      }
      jy(L, t);
    });
  }
  function Kl(e, t, a) {
    return {
      instance: e,
      listener: t,
      currentTarget: a
    };
  }
  function eo(e, t) {
    for (var a = t + "Capture", r = []; e !== null; ) {
      var u = e, o = u.stateNode;
      if (u = u.tag, u !== 5 && u !== 26 && u !== 27 || o === null || (u = pl(e, a), u != null && r.unshift(
        Kl(e, u, o)
      ), u = pl(e, t), u != null && r.push(
        Kl(e, u, o)
      )), e.tag === 3) return r;
      e = e.return;
    }
    return [];
  }
  function Z1(e) {
    if (e === null) return null;
    do
      e = e.return;
    while (e && e.tag !== 5 && e.tag !== 27);
    return e || null;
  }
  function Fy(e, t, a, r, u) {
    for (var o = t._reactName, h = []; a !== null && a !== r; ) {
      var p = a, S = p.alternate, M = p.stateNode;
      if (p = p.tag, S !== null && S === r) break;
      p !== 5 && p !== 26 && p !== 27 || M === null || (S = M, u ? (M = pl(a, o), M != null && h.unshift(
        Kl(a, M, S)
      )) : u || (M = pl(a, o), M != null && h.push(
        Kl(a, M, S)
      ))), a = a.return;
    }
    h.length !== 0 && e.push({ event: t, listeners: h });
  }
  var P1 = /\r\n?/g, J1 = /\u0000|\uFFFD/g;
  function Xy(e) {
    return (typeof e == "string" ? e : "" + e).replace(P1, `
`).replace(J1, "");
  }
  function Iy(e, t) {
    return t = Xy(t), Xy(e) === t;
  }
  function De(e, t, a, r, u, o) {
    switch (a) {
      case "children":
        if (typeof r == "string")
          t === "body" || t === "textarea" && r === "" || lr(e, r);
        else if (typeof r == "number" || typeof r == "bigint")
          t !== "body" && lr(e, "" + r);
        else return;
        break;
      case "className":
        Is(e, "class", r);
        break;
      case "tabIndex":
        Is(e, "tabindex", r);
        break;
      case "dir":
      case "role":
      case "viewBox":
      case "width":
      case "height":
        Is(e, a, r);
        break;
      case "style":
        Hm(e, r, o);
        return;
      case "data":
        if (t !== "object") {
          Is(e, "data", r);
          break;
        }
      case "src":
      case "href":
        if (r === "" && (t !== "a" || a !== "href")) {
          e.removeAttribute(a);
          break;
        }
        if (r == null || typeof r == "function" || typeof r == "symbol" || typeof r == "boolean") {
          e.removeAttribute(a);
          break;
        }
        r = Ks(r), e.setAttribute(a, r);
        break;
      case "action":
      case "formAction":
        if (typeof r == "function") {
          e.setAttribute(
            a,
            "javascript:throw new Error('A React form was unexpectedly submitted. If you called form.submit() manually, consider using form.requestSubmit() instead. If you\\'re trying to use event.stopPropagation() in a submit event handler, consider also calling event.preventDefault().')"
          );
          break;
        } else
          typeof o == "function" && (a === "formAction" ? (t !== "input" && De(e, t, "name", u.name, u, null), De(
            e,
            t,
            "formEncType",
            u.formEncType,
            u,
            null
          ), De(
            e,
            t,
            "formMethod",
            u.formMethod,
            u,
            null
          ), De(
            e,
            t,
            "formTarget",
            u.formTarget,
            u,
            null
          )) : (De(e, t, "encType", u.encType, u, null), De(e, t, "method", u.method, u, null), De(e, t, "target", u.target, u, null)));
        if (r == null || typeof r == "symbol" || typeof r == "boolean") {
          e.removeAttribute(a);
          break;
        }
        r = Ks(r), e.setAttribute(a, r);
        break;
      case "onClick":
        r != null && (e.onclick = Hn);
        return;
      case "onScroll":
        r != null && be("scroll", e);
        return;
      case "onScrollEnd":
        r != null && be("scrollend", e);
        return;
      case "dangerouslySetInnerHTML":
        if (r != null) {
          if (typeof r != "object" || !("__html" in r))
            throw Error(s(61));
          if (a = r.__html, a != null) {
            if (u.children != null) throw Error(s(60));
            (o != null ? o.__html : void 0) !== a && (e.innerHTML = a);
          }
        }
        break;
      case "multiple":
        e.multiple = r && typeof r != "function" && typeof r != "symbol";
        break;
      case "muted":
        e.muted = r && typeof r != "function" && typeof r != "symbol";
        break;
      case "suppressContentEditableWarning":
      case "suppressHydrationWarning":
      case "defaultValue":
      case "defaultChecked":
      case "innerHTML":
      case "ref":
        break;
      case "autoFocus":
        break;
      case "xlinkHref":
        if (r == null || typeof r == "function" || typeof r == "boolean" || typeof r == "symbol") {
          e.removeAttribute("xlink:href");
          break;
        }
        a = Ks(r), e.setAttributeNS(
          "http://www.w3.org/1999/xlink",
          "xlink:href",
          a
        );
        break;
      case "contentEditable":
      case "spellCheck":
      case "draggable":
      case "value":
      case "autoReverse":
      case "externalResourcesRequired":
      case "focusable":
      case "preserveAlpha":
        r != null && typeof r != "function" && typeof r != "symbol" ? e.setAttribute(a, r) : e.removeAttribute(a);
        break;
      case "inert":
      case "allowFullScreen":
      case "async":
      case "autoPlay":
      case "controls":
      case "credentialless":
      case "default":
      case "defer":
      case "disabled":
      case "disablePictureInPicture":
      case "disableRemotePlayback":
      case "formNoValidate":
      case "hidden":
      case "loop":
      case "noModule":
      case "noValidate":
      case "open":
      case "playsInline":
      case "readOnly":
      case "required":
      case "reversed":
      case "scoped":
      case "seamless":
      case "itemScope":
        r && typeof r != "function" && typeof r != "symbol" ? e.setAttribute(a, "") : e.removeAttribute(a);
        break;
      case "capture":
      case "download":
        r === !0 ? e.setAttribute(a, "") : r !== !1 && r != null && typeof r != "function" && typeof r != "symbol" ? e.setAttribute(a, r) : e.removeAttribute(a);
        break;
      case "cols":
      case "rows":
      case "size":
      case "span":
        r != null && typeof r != "function" && typeof r != "symbol" && !isNaN(r) && 1 <= r ? e.setAttribute(a, r) : e.removeAttribute(a);
        break;
      case "rowSpan":
      case "start":
        r == null || typeof r == "function" || typeof r == "symbol" || isNaN(r) ? e.removeAttribute(a) : e.setAttribute(a, r);
        break;
      case "popover":
        be("beforetoggle", e), be("toggle", e), Xs(e, "popover", r);
        break;
      case "xlinkActuate":
        li(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:actuate",
          r
        );
        break;
      case "xlinkArcrole":
        li(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:arcrole",
          r
        );
        break;
      case "xlinkRole":
        li(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:role",
          r
        );
        break;
      case "xlinkShow":
        li(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:show",
          r
        );
        break;
      case "xlinkTitle":
        li(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:title",
          r
        );
        break;
      case "xlinkType":
        li(
          e,
          "http://www.w3.org/1999/xlink",
          "xlink:type",
          r
        );
        break;
      case "xmlBase":
        li(
          e,
          "http://www.w3.org/XML/1998/namespace",
          "xml:base",
          r
        );
        break;
      case "xmlLang":
        li(
          e,
          "http://www.w3.org/XML/1998/namespace",
          "xml:lang",
          r
        );
        break;
      case "xmlSpace":
        li(
          e,
          "http://www.w3.org/XML/1998/namespace",
          "xml:space",
          r
        );
        break;
      case "is":
        Xs(e, "is", r);
        break;
      case "innerText":
      case "textContent":
        return;
      default:
        if (!(2 < a.length) || a[0] !== "o" && a[0] !== "O" || a[1] !== "n" && a[1] !== "N")
          a = yS.get(a) || a, Xs(e, a, r);
        else return;
    }
    ze = !0;
  }
  function cd(e, t, a, r, u, o) {
    switch (a) {
      case "style":
        Hm(e, r, o);
        return;
      case "dangerouslySetInnerHTML":
        if (r != null) {
          if (typeof r != "object" || !("__html" in r))
            throw Error(s(61));
          if (a = r.__html, a != null) {
            if (u.children != null) throw Error(s(60));
            (o != null ? o.__html : void 0) !== a && (e.innerHTML = a);
          }
        }
        break;
      case "children":
        if (typeof r == "string") lr(e, r);
        else if (typeof r == "number" || typeof r == "bigint")
          lr(e, "" + r);
        else return;
        break;
      case "onScroll":
        r != null && be("scroll", e);
        return;
      case "onScrollEnd":
        r != null && be("scrollend", e);
        return;
      case "onClick":
        r != null && (e.onclick = Hn);
        return;
      case "suppressContentEditableWarning":
      case "suppressHydrationWarning":
      case "innerHTML":
      case "ref":
        return;
      case "innerText":
      case "textContent":
        return;
      default:
        if (!Cm.hasOwnProperty(a))
          e: {
            if (a[0] === "o" && a[1] === "n" && (u = a.endsWith("Capture"), o = a.slice(2, u ? a.length - 7 : void 0), t = e[qt] || null, t = t != null ? t[a] : null, typeof t == "function" && e.removeEventListener(o, t, u), typeof r == "function")) {
              typeof t != "function" && t !== null && (a in e ? e[a] = null : e.hasAttribute(a) && e.removeAttribute(a)), e.addEventListener(o, r, u);
              break e;
            }
            ze = !0, a in e ? e[a] = r : r === !0 ? e.setAttribute(a, "") : Xs(e, a, r);
          }
        return;
    }
    ze = !0;
  }
  function Tt(e, t, a) {
    switch (t) {
      case "div":
      case "span":
      case "svg":
      case "path":
      case "a":
      case "g":
      case "p":
      case "li":
        break;
      case "img":
        be("error", e), be("load", e);
        var r = !1, u = !1, o;
        for (o in a)
          if (a.hasOwnProperty(o)) {
            var h = a[o];
            if (h != null)
              switch (o) {
                case "src":
                  r = !0;
                  break;
                case "srcSet":
                  u = !0;
                  break;
                case "children":
                case "dangerouslySetInnerHTML":
                  throw Error(s(137, t));
                default:
                  De(e, t, o, h, a, null);
              }
          }
        u && De(e, t, "srcSet", a.srcSet, a, null), r && De(e, t, "src", a.src, a, null);
        return;
      case "input":
        be("invalid", e);
        var p = o = h = u = null, S = null, M = null;
        for (r in a)
          if (a.hasOwnProperty(r)) {
            var C = a[r];
            if (C != null)
              switch (r) {
                case "name":
                  u = C;
                  break;
                case "type":
                  h = C;
                  break;
                case "checked":
                  S = C;
                  break;
                case "defaultChecked":
                  M = C;
                  break;
                case "value":
                  o = C;
                  break;
                case "defaultValue":
                  p = C;
                  break;
                case "children":
                case "dangerouslySetInnerHTML":
                  if (C != null)
                    throw Error(s(137, t));
                  break;
                default:
                  De(e, t, r, C, a, null);
              }
          }
        Gm(
          e,
          o,
          p,
          S,
          M,
          h,
          u,
          !1
        );
        return;
      case "select":
        be("invalid", e), r = h = o = null;
        for (u in a)
          if (a.hasOwnProperty(u) && (p = a[u], p != null))
            switch (u) {
              case "value":
                o = p;
                break;
              case "defaultValue":
                h = p;
                break;
              case "multiple":
                r = p;
              default:
                De(e, t, u, p, a, null);
            }
        t = o, a = h, e.multiple = !!r, t != null ? rr(e, !!r, t, !1) : a != null && rr(e, !!r, a, !0);
        return;
      case "textarea":
        be("invalid", e), o = u = r = null;
        for (h in a)
          if (a.hasOwnProperty(h) && (p = a[h], p != null))
            switch (h) {
              case "value":
                r = p;
                break;
              case "defaultValue":
                u = p;
                break;
              case "children":
                o = p;
                break;
              case "dangerouslySetInnerHTML":
                if (p != null) throw Error(s(91));
                break;
              default:
                De(e, t, h, p, a, null);
            }
        Bm(e, r, u, o);
        return;
      case "option":
        for (S in a)
          if (a.hasOwnProperty(S) && (r = a[S], r != null))
            switch (S) {
              case "selected":
                e.selected = r && typeof r != "function" && typeof r != "symbol";
                break;
              default:
                De(e, t, S, r, a, null);
            }
        return;
      case "dialog":
        be("beforetoggle", e), be("toggle", e), be("cancel", e), be("close", e);
        break;
      case "iframe":
      case "object":
        be("load", e);
        break;
      case "video":
      case "audio":
        for (r = 0; r < Il.length; r++)
          be(Il[r], e);
        break;
      case "image":
        be("error", e), be("load", e);
        break;
      case "details":
        be("toggle", e);
        break;
      case "embed":
      case "source":
      case "link":
        be("error", e), be("load", e);
      case "area":
      case "base":
      case "br":
      case "col":
      case "hr":
      case "keygen":
      case "meta":
      case "param":
      case "track":
      case "wbr":
      case "menuitem":
        for (M in a)
          if (a.hasOwnProperty(M) && (r = a[M], r != null))
            switch (M) {
              case "children":
              case "dangerouslySetInnerHTML":
                throw Error(s(137, t));
              default:
                De(e, t, M, r, a, null);
            }
        return;
      default:
        if (fc(t)) {
          for (C in a)
            a.hasOwnProperty(C) && (r = a[C], r !== void 0 && cd(
              e,
              t,
              C,
              r,
              a,
              void 0
            ));
          return;
        }
    }
    for (p in a)
      a.hasOwnProperty(p) && (r = a[p], r != null && De(e, t, p, r, a, null));
  }
  var W1 = {};
  function e2(e, t, a, r) {
    switch (t) {
      case "div":
      case "span":
      case "svg":
      case "path":
      case "a":
      case "g":
      case "p":
      case "li":
        break;
      case "input":
        var u = null, o = null, h = null, p = null, S = null, M = null, C = null;
        for (R in a) {
          var L = a[R];
          if (a.hasOwnProperty(R) && L != null)
            switch (R) {
              case "checked":
                break;
              case "value":
                break;
              case "defaultValue":
                S = L;
              default:
                r.hasOwnProperty(R) || De(e, t, R, null, r, L);
            }
        }
        for (var z in r) {
          var R = r[z];
          if (L = a[z], r.hasOwnProperty(z) && (R != null || L != null))
            switch (z) {
              case "type":
                R !== L && (ze = !0), o = R;
                break;
              case "name":
                R !== L && (ze = !0), u = R;
                break;
              case "checked":
                R !== L && (ze = !0), M = R;
                break;
              case "defaultChecked":
                R !== L && (ze = !0), C = R;
                break;
              case "value":
                R !== L && (ze = !0), h = R;
                break;
              case "defaultValue":
                R !== L && (ze = !0), p = R;
                break;
              case "children":
              case "dangerouslySetInnerHTML":
                if (R != null)
                  throw Error(s(137, t));
                break;
              default:
                R !== L && De(
                  e,
                  t,
                  z,
                  R,
                  r,
                  L
                );
            }
        }
        oc(
          e,
          h,
          p,
          S,
          M,
          C,
          o,
          u
        );
        return;
      case "select":
        R = h = p = z = null;
        for (o in a)
          if (S = a[o], a.hasOwnProperty(o) && S != null)
            switch (o) {
              case "value":
                break;
              case "multiple":
                R = S;
              default:
                r.hasOwnProperty(o) || De(
                  e,
                  t,
                  o,
                  null,
                  r,
                  S
                );
            }
        for (u in r)
          if (o = r[u], S = a[u], r.hasOwnProperty(u) && (o != null || S != null))
            switch (u) {
              case "value":
                o !== S && (ze = !0), z = o;
                break;
              case "defaultValue":
                o !== S && (ze = !0), p = o;
                break;
              case "multiple":
                o !== S && (ze = !0), h = o;
              default:
                o !== S && De(
                  e,
                  t,
                  u,
                  o,
                  r,
                  S
                );
            }
        t = p, a = h, r = R, z != null ? rr(e, !!a, z, !1) : !!r != !!a && (t != null ? rr(e, !!a, t, !0) : rr(e, !!a, a ? [] : "", !1));
        return;
      case "textarea":
        R = z = null;
        for (p in a)
          if (u = a[p], a.hasOwnProperty(p) && u != null && !r.hasOwnProperty(p))
            switch (p) {
              case "value":
                break;
              case "children":
                break;
              default:
                De(e, t, p, null, r, u);
            }
        for (h in r)
          if (u = r[h], o = a[h], r.hasOwnProperty(h) && (u != null || o != null))
            switch (h) {
              case "value":
                u !== o && (ze = !0), z = u;
                break;
              case "defaultValue":
                u !== o && (ze = !0), R = u;
                break;
              case "children":
                break;
              case "dangerouslySetInnerHTML":
                if (u != null) throw Error(s(91));
                break;
              default:
                u !== o && De(e, t, h, u, r, o);
            }
        Vm(e, z, R);
        return;
      case "option":
        for (var K in a)
          if (z = a[K], a.hasOwnProperty(K) && z != null && !r.hasOwnProperty(K))
            switch (K) {
              case "selected":
                e.selected = !1;
                break;
              default:
                De(
                  e,
                  t,
                  K,
                  null,
                  r,
                  z
                );
            }
        for (S in r)
          if (z = r[S], R = a[S], r.hasOwnProperty(S) && z !== R && (z != null || R != null))
            switch (S) {
              case "selected":
                z !== R && (ze = !0), e.selected = z && typeof z != "function" && typeof z != "symbol";
                break;
              default:
                De(
                  e,
                  t,
                  S,
                  z,
                  r,
                  R
                );
            }
        return;
      case "img":
      case "link":
      case "area":
      case "base":
      case "br":
      case "col":
      case "embed":
      case "hr":
      case "keygen":
      case "meta":
      case "param":
      case "source":
      case "track":
      case "wbr":
      case "menuitem":
        for (var W in a)
          z = a[W], a.hasOwnProperty(W) && z != null && !r.hasOwnProperty(W) && De(e, t, W, null, r, z);
        for (M in r)
          if (z = r[M], R = a[M], r.hasOwnProperty(M) && z !== R && (z != null || R != null))
            switch (M) {
              case "children":
              case "dangerouslySetInnerHTML":
                if (z != null)
                  throw Error(s(137, t));
                break;
              default:
                De(
                  e,
                  t,
                  M,
                  z,
                  r,
                  R
                );
            }
        return;
      default:
        if (fc(t)) {
          for (var me in a)
            z = a[me], a.hasOwnProperty(me) && z !== void 0 && !r.hasOwnProperty(me) && cd(
              e,
              t,
              me,
              void 0,
              r,
              z
            );
          for (C in r)
            z = r[C], R = a[C], !r.hasOwnProperty(C) || z === R || z === void 0 && R === void 0 || cd(
              e,
              t,
              C,
              z,
              r,
              R
            );
          return;
        }
    }
    for (var A in a)
      z = a[A], a.hasOwnProperty(A) && z != null && !r.hasOwnProperty(A) && De(e, t, A, null, r, z);
    for (L in r)
      z = r[L], R = a[L], !r.hasOwnProperty(L) || z === R || z == null && R == null || De(e, t, L, z, r, R);
  }
  function Ky(e) {
    switch (e) {
      case "css":
      case "script":
      case "font":
      case "img":
      case "image":
      case "input":
      case "link":
        return !0;
      default:
        return !1;
    }
  }
  function t2() {
    if (typeof performance.getEntriesByType == "function") {
      for (var e = 0, t = 0, a = performance.getEntriesByType("resource"), r = 0; r < a.length; r++) {
        var u = a[r], o = u.transferSize, h = u.initiatorType, p = u.duration;
        if (o && p && Ky(h)) {
          for (h = 0, p = u.responseEnd, r += 1; r < a.length; r++) {
            var S = a[r], M = S.startTime;
            if (M > p) break;
            var C = S.transferSize, L = S.initiatorType;
            C && Ky(L) && (S = S.responseEnd, h += C * (S < p ? 1 : (p - M) / (S - M)));
          }
          if (--r, t += 8 * (o + h) / (u.duration / 1e3), e++, 10 < e) break;
        }
      }
      if (0 < e) return t / e / 1e6;
    }
    return navigator.connection && (e = navigator.connection.downlink, typeof e == "number") ? e : 5;
  }
  var fd = null, dd = null;
  function Ql(e) {
    return e.nodeType === 9 ? e : e.ownerDocument;
  }
  function Qy(e) {
    switch (e) {
      case "http://www.w3.org/2000/svg":
        return 1;
      case "http://www.w3.org/1998/Math/MathML":
        return 2;
      default:
        return 0;
    }
  }
  function Zy(e, t) {
    if (e === 0)
      switch (t) {
        case "svg":
          return 1;
        case "math":
          return 2;
        default:
          return 0;
      }
    return e === 1 && t === "foreignObject" ? 0 : e;
  }
  function Py(e, t, a, r) {
    return a = Ql(
      a
    ).createElement(e), a[wt] = r, a[qt] = t, Tt(a, e, t), ft(a), a;
  }
  function hd(e, t) {
    return e === "textarea" || e === "noscript" || typeof t.children == "string" || typeof t.children == "number" || typeof t.children == "bigint" || typeof t.dangerouslySetInnerHTML == "object" && t.dangerouslySetInnerHTML !== null && t.dangerouslySetInnerHTML.__html != null;
  }
  var md = null;
  function n2() {
    var e = window.event;
    return e && e.type === "popstate" ? e === md ? !1 : (md = e, !0) : (md = null, !1);
  }
  var pd = typeof setTimeout == "function" ? setTimeout : void 0, i2 = typeof clearTimeout == "function" ? clearTimeout : void 0, Jy = typeof Promise == "function" ? Promise : void 0, Wy = typeof requestAnimationFrame == "function" ? requestAnimationFrame : pd, a2 = typeof queueMicrotask == "function" ? queueMicrotask : typeof Jy < "u" ? function(e) {
    return Jy.resolve(null).then(e).catch(r2);
  } : pd;
  function r2(e) {
    setTimeout(function() {
      throw e;
    });
  }
  function Ii(e) {
    return e === "head";
  }
  function ev(e, t) {
    var a = t, r = 0;
    do {
      var u = a.nextSibling;
      if (e.removeChild(a), u && u.nodeType === 8)
        if (a = u.data, a === "/$" || a === "/&") {
          if (r === 0) {
            e.removeChild(u), jr(t);
            return;
          }
          r--;
        } else if (a === "$" || a === "$?" || a === "$~" || a === "$!" || a === "&")
          r++;
        else if (a === "html")
          xd(
            e.ownerDocument.documentElement
          );
        else if (a === "head") {
          a = e.ownerDocument.head, xd(a);
          for (var o = a.firstChild; o; ) {
            var h = o.nextSibling, p = o.nodeName;
            o[hl] || p === "SCRIPT" || p === "STYLE" || p === "LINK" && o.rel.toLowerCase() === "stylesheet" || a.removeChild(o), o = h;
          }
        } else
          a === "body" && xd(e.ownerDocument.body);
      a = u;
    } while (a);
    jr(t);
  }
  function tv(e, t) {
    var a = e;
    e = 0;
    do {
      var r = a.nextSibling;
      if (a.nodeType === 1 ? t ? (a._stashedDisplay = a.style.display, a.style.display = "none") : (a.style.display = a._stashedDisplay || "", a.getAttribute("style") === "" && a.removeAttribute("style")) : a.nodeType === 3 && (t ? (a._stashedText = a.nodeValue, a.nodeValue = "") : a.nodeValue = a._stashedText || ""), r && r.nodeType === 8)
        if (a = r.data, a === "/$") {
          if (e === 0) break;
          e--;
        } else
          a !== "$" && a !== "$?" && a !== "$~" && a !== "$!" || e++;
      a = r;
    } while (a);
  }
  function nv(e, t, a) {
    if (t = CSS.escape(t) !== t ? "r-" + btoa(t).replace(/=/g, "") : t, e.style.viewTransitionName = t, a != null && (e.style.viewTransitionClass = a), a = getComputedStyle(e), a.display === "inline") {
      if (t = e.getClientRects(), t.length === 1) var r = 1;
      else
        for (var u = r = 0; u < t.length; u++) {
          var o = t[u];
          0 < o.width && 0 < o.height && r++;
        }
      r === 1 && (e = e.style, e.display = t.length === 1 ? "inline-block" : "block", e.marginTop = "-" + a.paddingTop, e.marginBottom = "-" + a.paddingBottom);
    }
  }
  function iv(e, t) {
    e = e.style, t = t.style;
    var a = t != null ? t.hasOwnProperty("viewTransitionName") ? t.viewTransitionName : t.hasOwnProperty("view-transition-name") ? t["view-transition-name"] : null : null;
    e.viewTransitionName = a == null || typeof a == "boolean" ? "" : ("" + a).trim(), a = t != null ? t.hasOwnProperty("viewTransitionClass") ? t.viewTransitionClass : t.hasOwnProperty("view-transition-class") ? t["view-transition-class"] : null : null, e.viewTransitionClass = a == null || typeof a == "boolean" ? "" : ("" + a).trim(), e.display === "inline-block" && (t == null ? e.display = e.margin = "" : (a = t.display, e.display = a == null || typeof a == "boolean" ? "" : a, a = t.margin, a != null ? e.margin = a : (a = t.hasOwnProperty("marginTop") ? t.marginTop : t["margin-top"], e.marginTop = a == null || typeof a == "boolean" ? "" : a, t = t.hasOwnProperty("marginBottom") ? t.marginBottom : t["margin-bottom"], e.marginBottom = t == null || typeof t == "boolean" ? "" : t)));
  }
  function l2(e, t, a) {
    return a = a.ownerDocument.defaultView, {
      rect: e,
      abs: t.position === "absolute" || t.position === "fixed",
      clip: t.clipPath !== "none" || t.overflow !== "visible" || t.filter !== "none" || t.mask !== "none" || t.mask !== "none" || t.borderRadius !== "0px",
      view: 0 <= e.bottom && 0 <= e.right && e.top <= a.innerHeight && e.left <= a.innerWidth
    };
  }
  function gd(e) {
    var t = e.getBoundingClientRect(), a = getComputedStyle(e);
    return l2(t, a, e);
  }
  function s2(e) {
    return e.documentElement.clientHeight;
  }
  function u2(e) {
    this.addEventListener("load", e), this.addEventListener("error", e);
  }
  function o2(e, t, a, r, u, o, h, p, S) {
    var M = t.nodeType === 9 ? t : t.ownerDocument;
    try {
      var C = M.startViewTransition({
        update: function() {
          var z = M.defaultView, R = z.navigation && z.navigation.transition, K = M.fonts.status;
          r();
          var W = [];
          if (K === "loaded" && (s2(M), M.fonts.status === "loading" && W.push(M.fonts.ready)), K = W.length, e !== null)
            for (var me = e.suspenseyImages, A = 0, _ = 0; _ < me.length; _++) {
              var N = me[_];
              if (!N.complete) {
                var $ = N.getBoundingClientRect();
                if (0 < $.bottom && 0 < $.right && $.top < z.innerHeight && $.left < z.innerWidth) {
                  if (A += Ev(N), A > io) {
                    W.length = K;
                    break;
                  }
                  N = new Promise(
                    u2.bind(N)
                  ), W.push(N);
                }
              }
            }
          if (0 < W.length)
            return z = Promise.race([
              Promise.all(W),
              new Promise(function(J) {
                return setTimeout(J, 500);
              })
            ]).then(u, u), (R ? Promise.allSettled([R.finished, z]) : z).then(o, o);
          if (u(), R)
            return R.finished.then(
              o,
              o
            );
          o();
        },
        types: a
      });
      M.__reactViewTransition = C;
      var L = [];
      return C.ready.then(
        function() {
          for (var z = M.documentElement.getAnimations({
            subtree: !0
          }), R = 0; R < z.length; R++) {
            var K = z[R], W = K.effect, me = W.pseudoElement;
            if (me != null && me.startsWith("::view-transition")) {
              L.push(K), K = W.getKeyframes();
              for (var A = me = void 0, _ = !0, N = 0; N < K.length; N++) {
                var $ = K[N], J = $.width;
                if (me === void 0) me = J;
                else if (me !== J) {
                  _ = !1;
                  break;
                }
                if (J = $.height, A === void 0) A = J;
                else if (A !== J) {
                  _ = !1;
                  break;
                }
                delete $.width, delete $.height, $.transform === "none" && delete $.transform;
              }
              _ && me !== void 0 && A !== void 0 && (W.setKeyframes(K), _ = getComputedStyle(
                W.target,
                W.pseudoElement
              ), _.width !== me || _.height !== A) && (_ = K[0], _.width = me, _.height = A, _ = K[K.length - 1], _.width = me, _.height = A, W.setKeyframes(K));
            }
          }
          h();
        },
        function(z) {
          M.__reactViewTransition === C && (M.__reactViewTransition = null);
          try {
            if (typeof z == "object" && z !== null)
              switch (z.name) {
                case "InvalidStateError":
                  (z.message === "View transition was skipped because document visibility state is hidden." || z.message === "Skipping view transition because document visibility state has become hidden." || z.message === "Skipping view transition because viewport size changed." || z.message === "Transition was aborted because of invalid state") && (z = null);
              }
            z !== null && S(z);
          } finally {
            r(), u(), h();
          }
        }
      ), C.finished.finally(function() {
        for (var z = 0; z < L.length; z++)
          L[z].cancel();
        M.__reactViewTransition === C && (M.__reactViewTransition = null), p();
      }), C;
    } catch {
      return r(), u(), h(), null;
    }
  }
  function Va(e, t) {
    this._scope = document.documentElement, this._selector = "::view-transition-" + e + "(" + t + ")";
  }
  Va.prototype.animate = function(e, t) {
    return t = typeof t == "number" ? { duration: t } : se({}, t), t.pseudoElement = this._selector, this._scope.animate(e, t);
  }, Va.prototype.getAnimations = function() {
    for (var e = this._scope, t = this._selector, a = e.getAnimations({ subtree: !0 }), r = [], u = 0; u < a.length; u++) {
      var o = a[u].effect;
      o !== null && o.target === e && o.pseudoElement === t && r.push(a[u]);
    }
    return r;
  }, Va.prototype.getComputedStyle = function() {
    return getComputedStyle(this._scope, this._selector);
  };
  function av(e) {
    return {
      name: e,
      group: new Va("group", e),
      imagePair: new Va("image-pair", e),
      old: new Va("old", e),
      new: new Va("new", e)
    };
  }
  function on(e) {
    this._fragmentFiber = e, this._observers = this._eventListeners = null;
  }
  on.prototype.addEventListener = function(e, t, a) {
    var r = null, u = null;
    if (!(a != null && typeof a != "boolean" && (r = a.signal || null, r !== null && r.aborted))) {
      this._eventListeners === null && (this._eventListeners = []);
      var o = this._eventListeners;
      if (lv(o, e, t, a) === -1) {
        var h = this, p = t;
        a != null && typeof a != "boolean" && a.once === !0 && (p = function(S) {
          h.removeEventListener(
            e,
            t,
            a
          ), typeof t == "function" ? t.call(this, S) : t.handleEvent(S);
        }), r !== null && (u = h.removeEventListener.bind(
          h,
          e,
          t,
          a
        ), r.addEventListener("abort", u, { once: !0 }), u = r.removeEventListener.bind(r, "abort", u)), r = kr(a), o.push({
          type: e,
          listener: t,
          optionsOrUseCapture: a,
          attachedListener: p,
          cleanup: u
        }), y(
          this._fragmentFiber.child,
          !1,
          c2,
          e,
          p,
          r
        );
      }
      this._eventListeners = o;
    }
  };
  function c2(e, t, a, r) {
    return G(e).addEventListener(
      t,
      a,
      r
    ), !1;
  }
  on.prototype.removeEventListener = function(e, t, a) {
    var r = this._eventListeners;
    if (r !== null && (t = lv(
      r,
      e,
      t,
      a
    ), t !== -1)) {
      var u = r[t];
      a = u.attachedListener;
      var o = u.cleanup;
      u = kr(u.optionsOrUseCapture), y(
        this._fragmentFiber.child,
        !1,
        f2,
        e,
        a,
        u
      ), r.splice(t, 1), o !== null && o();
    }
  };
  function f2(e, t, a, r) {
    return G(e).removeEventListener(
      t,
      a,
      r
    ), !1;
  }
  function kr(e) {
    return e != null && typeof e != "boolean" && (e.once === !0 || e.signal instanceof AbortSignal) ? { capture: e.capture, passive: e.passive } : e;
  }
  function rv(e) {
    return e == null ? "c=0" : typeof e == "boolean" ? "c=" + (e ? "1" : "0") : "c=" + (e.capture ? "1" : "0");
  }
  function lv(e, t, a, r) {
    if (e.length === 0) return -1;
    r = rv(r);
    for (var u = 0; u < e.length; u++) {
      var o = e[u];
      if (o.type === t && o.listener === a && rv(o.optionsOrUseCapture) === r)
        return u;
    }
    return -1;
  }
  on.prototype.dispatchEvent = function(e) {
    var t = x(
      this._fragmentFiber
    );
    if (t === null) return !0;
    t = G(t);
    var a = this._eventListeners;
    if (a !== null && 0 < a.length || !e.bubbles) {
      var r = t.nodeType === 9 ? t.createComment("") : document.createTextNode("");
      if (a)
        for (var u = 0; u < a.length; u++) {
          var o = a[u];
          r.addEventListener(
            o.type,
            o.attachedListener,
            kr(o.optionsOrUseCapture)
          );
        }
      if (t.appendChild(r), e = r.dispatchEvent(e), a)
        for (u = 0; u < a.length; u++)
          o = a[u], r.removeEventListener(
            o.type,
            o.attachedListener,
            kr(o.optionsOrUseCapture)
          );
      return t.removeChild(r), e;
    }
    return t.dispatchEvent(e);
  }, on.prototype.focus = function(e) {
    y(
      this._fragmentFiber.child,
      !0,
      sv,
      e,
      void 0,
      void 0
    );
  };
  function sv(e, t) {
    return e.tag === 6 ? !1 : (e = G(e), x2(e, t));
  }
  on.prototype.focusLast = function(e) {
    var t = [];
    y(
      this._fragmentFiber.child,
      !0,
      yd,
      t,
      void 0,
      void 0
    );
    for (var a = t.length - 1; 0 <= a && !sv(t[a], e); a--) ;
  };
  function yd(e, t) {
    return t.push(e), !1;
  }
  on.prototype.blur = function() {
    var e = x(
      this._fragmentFiber
    );
    e !== null && (e = G(e), e = Ql(e).activeElement, e !== null && y(
      this._fragmentFiber.child,
      !1,
      d2,
      e,
      void 0,
      void 0
    ));
  };
  function d2(e, t) {
    return e.tag === 6 ? !1 : (e = G(e), e === t || e.contains(t) ? (t.blur(), !0) : !1);
  }
  on.prototype.observeUsing = function(e) {
    this._observers === null && (this._observers = /* @__PURE__ */ new Set()), this._observers.add(e), y(
      this._fragmentFiber.child,
      !1,
      h2,
      e,
      void 0,
      void 0
    );
  };
  function h2(e, t) {
    return e.tag === 6 || (e = G(e), t.observe(e)), !1;
  }
  on.prototype.unobserveUsing = function(e) {
    var t = this._observers;
    if (t !== null && t.has(e)) {
      t.delete(e), y(
        this._fragmentFiber.child,
        !1,
        m2,
        e,
        void 0,
        void 0
      );
      for (var a = t = 0; a < $n.length; a++) {
        var r = $n[a];
        r.fragmentInstance === this && r.observer === e ? e.unobserve(r.instance) : $n[t++] = r;
      }
      $n.length = t;
    }
  };
  function m2(e, t) {
    return e.tag === 6 || (e = G(e), t.unobserve(e)), !1;
  }
  var $n = [], vd = !1;
  function p2(e, t, a) {
    $n.push({
      fragmentInstance: e,
      observer: t,
      instance: a
    }), vd || (vd = !0, E2(function() {
      vd = !1;
      var r = $n;
      $n = [];
      for (var u = 0; u < r.length; u++) {
        var o = r[u];
        o.observer.unobserve(o.instance);
      }
    }));
  }
  on.prototype.getClientRects = function() {
    var e = [];
    return y(
      this._fragmentFiber.child,
      !1,
      g2,
      e,
      void 0,
      void 0
    ), e;
  };
  function g2(e, t) {
    if (e.tag === 6) {
      e = e.stateNode;
      var a = e.ownerDocument.createRange();
      a.selectNodeContents(e), t.push.apply(t, a.getClientRects());
    } else
      e = G(e), t.push.apply(t, e.getClientRects());
    return !1;
  }
  on.prototype.getRootNode = function(e) {
    var t = x(
      this._fragmentFiber
    );
    return t === null ? this : G(t).getRootNode(e);
  }, on.prototype.compareDocumentPosition = function(e) {
    var t = x(
      this._fragmentFiber
    );
    if (t === null) return Node.DOCUMENT_POSITION_DISCONNECTED;
    var a = [];
    y(
      this._fragmentFiber.child,
      !1,
      yd,
      a,
      void 0,
      void 0
    );
    var r = G(t);
    if (a.length === 0) {
      if (a = r, O(this._fragmentFiber)) {
        e: {
          for (t = this._fragmentFiber.return; t !== null; ) {
            if (t.tag === 4) {
              t = t.stateNode.containerInfo;
              break e;
            }
            if (t.tag === 3 || t.tag === 5 || t.tag === 27)
              break;
            t = t.return;
          }
          t = null;
        }
        t != null && (a = t);
      }
      t = this._fragmentFiber;
      var u = r = a.compareDocumentPosition(e);
      return a === e ? u = Node.DOCUMENT_POSITION_CONTAINS : r & Node.DOCUMENT_POSITION_CONTAINED_BY && (a = D(t)[1], a === null ? u = Node.DOCUMENT_POSITION_PRECEDING : (e = G(a).compareDocumentPosition(
        e
      ), u = e === 0 || e & Node.DOCUMENT_POSITION_FOLLOWING ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING)), u |= Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC;
    }
    t = G(a[0]), u = G(a[a.length - 1]);
    var o = O(this._fragmentFiber) ? t.parentElement : r;
    if (o == null)
      return Node.DOCUMENT_POSITION_DISCONNECTED;
    r = o.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_CONTAINED_BY, o = o.compareDocumentPosition(u) & Node.DOCUMENT_POSITION_CONTAINED_BY;
    var h = t.compareDocumentPosition(e), p = u.compareDocumentPosition(e), S = h & Node.DOCUMENT_POSITION_CONTAINED_BY || p & Node.DOCUMENT_POSITION_CONTAINED_BY;
    return p = r && o && h & Node.DOCUMENT_POSITION_FOLLOWING && p & Node.DOCUMENT_POSITION_PRECEDING, t = r && t === e || o && u === e || S || p ? Node.DOCUMENT_POSITION_CONTAINED_BY : !r && t === e || !o && u === e ? Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC : h, t & Node.DOCUMENT_POSITION_DISCONNECTED || t & Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC || y2(
      t,
      this._fragmentFiber,
      a[0],
      a[a.length - 1],
      e
    ) ? t : Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC;
  };
  function y2(e, t, a, r, u) {
    var o = va(u);
    if (e & Node.DOCUMENT_POSITION_CONTAINED_BY) {
      if (a = !!o)
        e: {
          for (; o !== null; ) {
            if (o.tag === 7 && (o === t || o.alternate === t)) {
              a = !0;
              break e;
            }
            o = o.return;
          }
          a = !1;
        }
      return a;
    }
    if (e & Node.DOCUMENT_POSITION_CONTAINS) {
      if (o === null)
        return o = u.ownerDocument, u === o || u === o.documentElement || u === o.body;
      e: {
        for (o = t, t = x(t); o !== null; ) {
          if (!(o.tag !== 5 && o.tag !== 3 && o.tag !== 27 || o !== t && o.alternate !== t)) {
            o = !0;
            break e;
          }
          o = o.return;
        }
        o = !1;
      }
      return o;
    }
    return e & Node.DOCUMENT_POSITION_PRECEDING ? ((t = !!o) && !(t = o === a) && (t = Me(
      a,
      o,
      Ee
    ), t === null ? t = !1 : (y(
      t,
      !0,
      de,
      o,
      a
    ), o = X, X = null, t = o !== null)), t) : e & Node.DOCUMENT_POSITION_FOLLOWING ? ((t = !!o) && !(t = o === r) && (t = Me(
      r,
      o,
      Ee
    ), t === null ? t = !1 : (y(
      t,
      !0,
      ue,
      o,
      r
    ), o = X, P = X = null, t = o !== null)), t) : !1;
  }
  function uv(e, t) {
    var a = e.ownerDocument.createRange();
    a.selectNodeContents(e), e = a.getBoundingClientRect(), window.scrollTo(
      window.scrollX + e.left,
      t ? window.scrollY + e.top : window.scrollY + e.bottom - window.innerHeight
    );
  }
  on.prototype.scrollIntoView = function(e) {
    if (typeof e == "object") throw Error(s(566));
    var t = [];
    y(
      this._fragmentFiber.child,
      !1,
      yd,
      t,
      void 0,
      void 0
    );
    var a = e !== !1;
    if (t.length === 0) {
      var r = D(
        this._fragmentFiber
      );
      if (r = a ? r[1] || r[0] || x(this._fragmentFiber) : r[0] || r[1], r === null) return;
      if (r.tag === 6) {
        e = G(r), uv(e, a);
        return;
      }
      if (r = G(r), r.nodeType !== 9) {
        if (r.nodeType === 11) {
          a = "host" in r ? r.host : null, a !== null && a.scrollIntoView(e);
          return;
        }
        r.scrollIntoView(e);
      }
    }
    for (r = a ? t.length - 1 : 0; r !== (a ? -1 : t.length); ) {
      var u = t[r];
      u.tag === 6 ? (u = G(u), uv(u, a)) : G(u).scrollIntoView(e), r += a ? -1 : 1;
    }
  };
  function v2(e, t) {
    return e = G(e), ov(e, t), !1;
  }
  function ov(e, t) {
    e.reactFragments == null && (e.reactFragments = /* @__PURE__ */ new Set()), e.reactFragments.add(t);
  }
  function cv(e, t) {
    var a = t._eventListeners;
    if (a !== null)
      for (var r = 0; r < a.length; r++) {
        var u = a[r];
        e.addEventListener(
          u.type,
          u.attachedListener,
          kr(u.optionsOrUseCapture)
        );
      }
    e.nodeType !== 3 && (a = t._observers, a !== null && a.forEach(function(o) {
      for (var h = 0, p = 0; p < $n.length; p++) {
        var S = $n[p];
        (S.fragmentInstance !== t || S.observer !== o || S.instance !== e) && ($n[h++] = S);
      }
      $n.length = h, o.observe(e);
    }), ov(e, t));
  }
  function b2(e, t) {
    var a = t._eventListeners;
    if (a !== null)
      for (var r = 0; r < a.length; r++) {
        var u = a[r];
        e.removeEventListener(
          u.type,
          u.attachedListener,
          kr(u.optionsOrUseCapture)
        );
      }
    e.nodeType !== 3 && (a = t._observers, a !== null && a.forEach(function(o) {
      typeof o.rootMargin == "string" ? p2(
        t,
        o,
        e
      ) : o.unobserve(e);
    }), e.reactFragments != null && e.reactFragments.delete(t));
  }
  function bd(e) {
    var t = e.firstChild;
    for (t && t.nodeType === 10 && (t = t.nextSibling); t; ) {
      var a = t;
      switch (t = t.nextSibling, a.nodeName) {
        case "HTML":
        case "HEAD":
        case "BODY":
          bd(a), Fs(a);
          continue;
        case "SCRIPT":
        case "STYLE":
          continue;
        case "LINK":
          if (a.rel.toLowerCase() === "stylesheet") continue;
      }
      e.removeChild(a);
    }
  }
  function w2(e, t, a, r) {
    for (; e.nodeType === 1; ) {
      var u = a;
      if (e.nodeName.toLowerCase() !== t.toLowerCase()) {
        if (!r && (e.nodeName !== "INPUT" || e.type !== "hidden"))
          break;
      } else if (r) {
        if (!e[hl])
          switch (t) {
            case "meta":
              if (!e.hasAttribute("itemprop")) break;
              return e;
            case "link":
              if (o = e.getAttribute("rel"), o === "stylesheet" && e.hasAttribute("data-precedence"))
                break;
              if (o !== u.rel || e.getAttribute("href") !== (u.href == null || u.href === "" ? null : u.href) || e.getAttribute("crossorigin") !== (u.crossOrigin == null ? null : u.crossOrigin) || e.getAttribute("title") !== (u.title == null ? null : u.title))
                break;
              return e;
            case "style":
              if (e.hasAttribute("data-precedence")) break;
              return e;
            case "script":
              if (o = e.getAttribute("src"), (o !== (u.src == null ? null : u.src) || e.getAttribute("type") !== (u.type == null ? null : u.type) || e.getAttribute("crossorigin") !== (u.crossOrigin == null ? null : u.crossOrigin)) && o && e.hasAttribute("async") && !e.hasAttribute("itemprop"))
                break;
              return e;
            default:
              return e;
          }
      } else if (t === "input" && e.type === "hidden") {
        var o = u.name == null ? null : "" + u.name;
        if (u.type === "hidden" && e.getAttribute("name") === o)
          return e;
      } else return e;
      if (e = wn(e.nextSibling), e === null) break;
    }
    return null;
  }
  function S2(e, t, a) {
    if (t === "") return null;
    for (; e.nodeType !== 3; )
      if ((e.nodeType !== 1 || e.nodeName !== "INPUT" || e.type !== "hidden") && !a || (e = wn(e.nextSibling), e === null)) return null;
    return e;
  }
  function fv(e, t) {
    for (; e.nodeType !== 8; )
      if ((e.nodeType !== 1 || e.nodeName !== "INPUT" || e.type !== "hidden") && !t || (e = wn(e.nextSibling), e === null)) return null;
    return e;
  }
  function wd(e) {
    return e.data === "$?" || e.data === "$~";
  }
  function Sd(e) {
    return e.data === "$!" || e.data === "$?" && e.ownerDocument.readyState !== "loading";
  }
  function _2(e, t) {
    var a = e.ownerDocument;
    if (e.data === "$~") e._reactRetry = t;
    else if (e.data !== "$?" || a.readyState !== "loading")
      t();
    else {
      var r = function() {
        t(), a.removeEventListener("DOMContentLoaded", r);
      };
      a.addEventListener("DOMContentLoaded", r), e._reactRetry = r;
    }
  }
  function wn(e) {
    for (; e != null; e = e.nextSibling) {
      var t = e.nodeType;
      if (t === 1 || t === 3) break;
      if (t === 8) {
        if (t = e.data, t === "$" || t === "$!" || t === "$?" || t === "$~" || t === "&" || t === "F!" || t === "F")
          break;
        if (t === "/$" || t === "/&") return null;
      }
    }
    return e;
  }
  var _d = null;
  function dv(e) {
    e = e.nextSibling;
    for (var t = 0; e; ) {
      if (e.nodeType === 8) {
        var a = e.data;
        if (a === "/$" || a === "/&") {
          if (t === 0)
            return wn(e.nextSibling);
          t--;
        } else
          a !== "$" && a !== "$!" && a !== "$?" && a !== "$~" && a !== "&" || t++;
      }
      e = e.nextSibling;
    }
    return null;
  }
  function hv(e) {
    e = e.previousSibling;
    for (var t = 0; e; ) {
      if (e.nodeType === 8) {
        var a = e.data;
        if (a === "$" || a === "$!" || a === "$?" || a === "$~" || a === "&") {
          if (t === 0) return e;
          t--;
        } else a !== "/$" && a !== "/&" || t++;
      }
      e = e.previousSibling;
    }
    return null;
  }
  function x2(e, t) {
    function a() {
      r = !0;
    }
    if (e.ownerDocument.activeElement === e) return !0;
    var r = !1;
    try {
      e.ownerDocument.addEventListener("focus", a, !0), (e.focus || HTMLElement.prototype.focus).call(e, t);
    } finally {
      e.ownerDocument.removeEventListener("focus", a, !0);
    }
    return r;
  }
  function E2(e) {
    Wy(function() {
      Wy(function(t) {
        return e(t);
      });
    });
  }
  function mv(e, t, a) {
    switch (t = Ql(a), e) {
      case "html":
        if (e = t.documentElement, !e) throw Error(s(452));
        return e;
      case "head":
        if (e = t.head, !e) throw Error(s(453));
        return e;
      case "body":
        if (e = t.body, !e) throw Error(s(454));
        return e;
      default:
        throw Error(s(451));
    }
  }
  function pv(e, t, a) {
    for (var r in a) {
      var u = a[r];
      a.hasOwnProperty(r) && u != null && De(e, t, r, null, W1, u);
    }
    a.dangerouslySetInnerHTML != null && (e.textContent = ""), e.onclick === Hn && (e.onclick = null), Fs(e);
  }
  function xd(e) {
    for (var t = e.attributes; t.length; )
      e.removeAttributeNode(t[0]);
    Fs(e);
  }
  var Sn = /* @__PURE__ */ new Map(), gv = /* @__PURE__ */ new Set();
  function Zl(e) {
    if (typeof e.getRootNode == "function") {
      var t = e.getRootNode();
      if (t.nodeType === 9 || t.nodeType === 11) return t;
    }
    return e.nodeType === 9 ? e : e.ownerDocument;
  }
  var bi = ee.d;
  ee.d = {
    f: T2,
    r: z2,
    D: A2,
    C: M2,
    L: N2,
    m: O2,
    X: C2,
    S: R2,
    M: D2
  };
  function T2() {
    var e = bi.f(), t = Ku();
    return e || t;
  }
  function z2(e) {
    var t = nr(e);
    t !== null && t.tag === 5 && t.type === "form" ? vg(t) : bi.r(e);
  }
  var Gr = typeof document > "u" ? null : document;
  function yv(e, t, a) {
    var r = Gr;
    if (r && typeof t == "string" && t) {
      var u = hn(t);
      u = 'link[rel="' + e + '"][href="' + u + '"]', typeof a == "string" && (u += '[crossorigin="' + a + '"]'), gv.has(u) || (gv.add(u), e = { rel: e, crossOrigin: a, href: t }, r.querySelector(u) === null && (t = r.createElement("link"), Tt(t, "link", e), ft(t), r.head.appendChild(t)));
    }
  }
  function A2(e) {
    bi.D(e), yv("dns-prefetch", e, null);
  }
  function M2(e, t) {
    bi.C(e, t), yv("preconnect", e, t);
  }
  function N2(e, t, a) {
    bi.L(e, t, a);
    var r = Gr;
    if (r && e && t) {
      var u = 'link[rel="preload"][as="' + hn(t) + '"]';
      t === "image" && a && a.imageSrcSet ? (u += '[imagesrcset="' + hn(
        a.imageSrcSet
      ) + '"]', typeof a.imageSizes == "string" && (u += '[imagesizes="' + hn(
        a.imageSizes
      ) + '"]')) : u += '[href="' + hn(e) + '"]';
      var o = u;
      switch (t) {
        case "style":
          o = Vr(e);
          break;
        case "script":
          o = Br(e);
      }
      if (!(Sn.has(o) || (e = se(
        {
          rel: "preload",
          href: t === "image" && a && a.imageSrcSet ? void 0 : e,
          as: t
        },
        a
      ), Sn.set(o, e), r.querySelector(u) !== null || t === "style" && r.querySelector(Pl(o)) || t === "script" && r.querySelector(Jl(o))))) {
        var h = r.createElement("link");
        Tt(h, "link", e), t === "style" && (h[Ys] = !0, h.onload = h.onerror = function() {
          Om(h);
        }), ft(h), r.head.appendChild(h);
      }
    }
  }
  function O2(e, t) {
    bi.m(e, t);
    var a = Gr;
    if (a && e) {
      var r = t && typeof t.as == "string" ? t.as : "script", u = 'link[rel="modulepreload"][as="' + hn(r) + '"][href="' + hn(e) + '"]', o = u;
      switch (r) {
        case "audioworklet":
        case "paintworklet":
        case "serviceworker":
        case "sharedworker":
        case "worker":
        case "script":
          o = Br(e);
      }
      if (!Sn.has(o) && (e = se({ rel: "modulepreload", href: e }, t), Sn.set(o, e), a.querySelector(u) === null)) {
        switch (r) {
          case "audioworklet":
          case "paintworklet":
          case "serviceworker":
          case "sharedworker":
          case "worker":
          case "script":
            if (a.querySelector(Jl(o)))
              return;
        }
        r = a.createElement("link"), Tt(r, "link", e), ft(r), a.head.appendChild(r);
      }
    }
  }
  function R2(e, t, a) {
    bi.S(e, t, a);
    var r = Gr;
    if (r && e) {
      var u = ir(r).hoistableStyles, o = Vr(e);
      t = t || "default";
      var h = u.get(o);
      if (!h) {
        var p = { loading: 0, preload: null };
        if (h = r.querySelector(
          Pl(o)
        ))
          p.loading = 5;
        else {
          e = se(
            { rel: "stylesheet", href: e, "data-precedence": t },
            a
          ), (a = Sn.get(o)) && Ed(e, a);
          var S = h = r.createElement("link");
          ft(S), Tt(S, "link", e), S._p = new Promise(function(M, C) {
            S.onload = M, S.onerror = C;
          }), S.addEventListener("load", function() {
            p.loading |= 1;
          }), S.addEventListener("error", function() {
            p.loading |= 2;
          }), p.loading |= 4, to(h, t, r);
        }
        h = {
          type: "stylesheet",
          instance: h,
          count: 1,
          state: p
        }, u.set(o, h);
      }
    }
  }
  function C2(e, t) {
    bi.X(e, t);
    var a = Gr;
    if (a && e) {
      var r = ir(a).hoistableScripts, u = Br(e), o = r.get(u);
      o || (o = a.querySelector(Jl(u)), o || (e = se({ src: e, async: !0 }, t), (t = Sn.get(u)) && Td(e, t), o = a.createElement("script"), ft(o), Tt(o, "link", e), a.head.appendChild(o)), o = {
        type: "script",
        instance: o,
        count: 1,
        state: null
      }, r.set(u, o));
    }
  }
  function D2(e, t) {
    bi.M(e, t);
    var a = Gr;
    if (a && e) {
      var r = ir(a).hoistableScripts, u = Br(e), o = r.get(u);
      o || (o = a.querySelector(Jl(u)), o || (e = se({ src: e, async: !0, type: "module" }, t), (t = Sn.get(u)) && Td(e, t), o = a.createElement("script"), ft(o), Tt(o, "link", e), a.head.appendChild(o)), o = {
        type: "script",
        instance: o,
        count: 1,
        state: null
      }, r.set(u, o));
    }
  }
  function vv(e, t, a, r) {
    var u = (u = Be.current) ? Zl(u) : null;
    if (!u) throw Error(s(446));
    switch (e) {
      case "meta":
      case "title":
        return null;
      case "style":
        return typeof a.precedence == "string" && typeof a.href == "string" ? (a = Vr(a.href), t = ir(
          u
        ).hoistableStyles, r = t.get(a), r || (r = {
          type: "style",
          instance: null,
          count: 0,
          state: null
        }, t.set(a, r)), r) : { type: "void", instance: null, count: 0, state: null };
      case "link":
        if (a.rel === "stylesheet" && typeof a.href == "string" && typeof a.precedence == "string") {
          e = Vr(a.href);
          var o = ir(
            u
          ).hoistableStyles, h = o.get(e);
          if (h || (u = u.ownerDocument || u, h = {
            type: "stylesheet",
            instance: null,
            count: 0,
            state: { loading: 0, preload: null }
          }, o.set(e, h), (o = u.querySelector(
            Pl(e)
          )) ? o._p || (h.instance = o, h.state.loading = 5) : (o = Sn.get(e), o || (o = {
            rel: "preload",
            as: "style",
            href: a.href,
            crossOrigin: a.crossOrigin,
            integrity: a.integrity,
            media: a.media,
            hrefLang: a.hrefLang,
            referrerPolicy: a.referrerPolicy
          }, Sn.set(e, o)), U2(
            u,
            e,
            o,
            h.state
          ))), t && r === null)
            throw Error(s(528, ""));
          return h;
        }
        if (t && r !== null)
          throw Error(s(529, ""));
        return null;
      case "script":
        return t = a.async, a = a.src, typeof a == "string" && t && typeof t != "function" && typeof t != "symbol" ? (a = Br(a), t = ir(
          u
        ).hoistableScripts, r = t.get(a), r || (r = {
          type: "script",
          instance: null,
          count: 0,
          state: null
        }, t.set(a, r)), r) : { type: "void", instance: null, count: 0, state: null };
      default:
        throw Error(s(444, e));
    }
  }
  function Vr(e) {
    return 'href="' + hn(e) + '"';
  }
  function Pl(e) {
    return 'link[rel="stylesheet"][' + e + "]";
  }
  function bv(e) {
    return se({}, e, {
      "data-precedence": e.precedence,
      precedence: null
    });
  }
  function U2(e, t, a, r) {
    if (t = e.querySelector(
      'link[rel="preload"][as="style"][' + t + "]"
    )) {
      if (t[Ys] !== !0) {
        r.loading = 1;
        return;
      }
    } else
      t = e.createElement("link"), t[Ys] = !0, t.onload = t.onerror = Om.bind(null, t), Tt(t, "link", a), ft(t), e.head.appendChild(t);
    r.preload = t, t.addEventListener("load", function() {
      return r.loading |= 1;
    }), t.addEventListener("error", function() {
      return r.loading |= 2;
    });
  }
  function Br(e) {
    return '[src="' + hn(e) + '"]';
  }
  function Jl(e) {
    return "script[async]" + e;
  }
  function wv(e, t, a) {
    if (t.count++, t.instance === null)
      switch (t.type) {
        case "style":
          var r = e.querySelector(
            'style[data-href~="' + hn(a.href) + '"]'
          );
          if (r)
            return t.instance = r, ft(r), r;
          var u = se({}, a, {
            "data-href": a.href,
            "data-precedence": a.precedence,
            href: null,
            precedence: null
          });
          return r = (e.ownerDocument || e).createElement(
            "style"
          ), ft(r), Tt(r, "style", u), to(r, a.precedence, e), t.instance = r;
        case "stylesheet":
          u = Vr(a.href);
          var o = e.querySelector(
            Pl(u)
          );
          if (o)
            return t.state.loading |= 4, t.instance = o, ft(o), o;
          r = bv(a), (u = Sn.get(u)) && Ed(r, u), o = (e.ownerDocument || e).createElement("link"), ft(o);
          var h = o;
          return h._p = new Promise(function(p, S) {
            h.onload = p, h.onerror = S;
          }), Tt(o, "link", r), t.state.loading |= 4, to(o, a.precedence, e), t.instance = o;
        case "script":
          return o = Br(a.src), (u = e.querySelector(
            Jl(o)
          )) ? (t.instance = u, ft(u), u) : (r = a, (u = Sn.get(o)) && (r = se({}, a), Td(r, u)), e = e.ownerDocument || e, u = e.createElement("script"), ft(u), Tt(u, "link", r), e.head.appendChild(u), t.instance = u);
        case "void":
          return null;
        default:
          throw Error(s(443, t.type));
      }
    else
      t.type === "stylesheet" && (t.state.loading & 4) === 0 && (r = t.instance, t.state.loading |= 4, to(r, a.precedence, e));
    return t.instance;
  }
  function to(e, t, a) {
    for (var r = a.querySelectorAll(
      'link[rel="stylesheet"][data-precedence],style[data-precedence]'
    ), u = r.length ? r[r.length - 1] : null, o = u, h = 0; h < r.length; h++) {
      var p = r[h];
      if (p.dataset.precedence === t) o = p;
      else if (o !== u) break;
    }
    o ? o.parentNode.insertBefore(e, o.nextSibling) : (t = a.nodeType === 9 ? a.head : a, t.insertBefore(e, t.firstChild));
  }
  function Ed(e, t) {
    e.crossOrigin == null && (e.crossOrigin = t.crossOrigin), e.referrerPolicy == null && (e.referrerPolicy = t.referrerPolicy), e.title == null && (e.title = t.title);
  }
  function Td(e, t) {
    e.crossOrigin == null && (e.crossOrigin = t.crossOrigin), e.referrerPolicy == null && (e.referrerPolicy = t.referrerPolicy), e.integrity == null && (e.integrity = t.integrity);
  }
  var no = null;
  function Sv(e, t, a) {
    if (no === null) {
      var r = /* @__PURE__ */ new Map(), u = no = /* @__PURE__ */ new Map();
      u.set(a, r);
    } else
      u = no, r = u.get(a), r || (r = /* @__PURE__ */ new Map(), u.set(a, r));
    if (r.has(e)) return r;
    for (r.set(e, null), a = a.getElementsByTagName(e), u = 0; u < a.length; u++) {
      var o = a[u];
      if (!(o[hl] || o[wt] || e === "link" && o.getAttribute("rel") === "stylesheet") && o.namespaceURI !== "http://www.w3.org/2000/svg") {
        var h = o.getAttribute(t) || "";
        h = e + h;
        var p = r.get(h);
        p ? p.push(o) : r.set(h, [o]);
      }
    }
    return r;
  }
  function zd(e, t, a) {
    e = e.ownerDocument || e, e.head.insertBefore(
      a,
      t === "title" ? e.querySelector("head > title") : null
    );
  }
  function $2(e, t, a) {
    if (a === 1 || t.itemProp != null) return !1;
    switch (e) {
      case "meta":
      case "title":
        return !0;
      case "style":
        if (typeof t.precedence != "string" || typeof t.href != "string" || t.href === "")
          break;
        return !0;
      case "link":
        if (typeof t.rel != "string" || typeof t.href != "string" || t.href === "" || t.onLoad || t.onError)
          break;
        switch (t.rel) {
          case "stylesheet":
            return e = t.disabled, typeof t.precedence == "string" && e == null;
          default:
            return !0;
        }
      case "script":
        if (t.async && typeof t.async != "function" && typeof t.async != "symbol" && !t.onLoad && !t.onError && t.src && typeof t.src == "string")
          return !0;
    }
    return !1;
  }
  function _v(e, t) {
    return e === "img" && t.src != null && t.src !== "" && t.onLoad == null && t.loading !== "lazy";
  }
  function xv(e) {
    return !(e.type === "stylesheet" && (e.state.loading & 3) === 0);
  }
  function Ev(e) {
    return (e.width || 100) * (e.height || 100) * (typeof devicePixelRatio == "number" ? devicePixelRatio : 1) * 0.25;
  }
  function Tv(e, t) {
    typeof t.decode == "function" && (e.imgCount++, t.complete || (e.imgBytes += Ev(t), e.suspenseyImages.push(t)), e = G2.bind(e), t.decode().then(e, e));
  }
  function L2(e, t, a, r) {
    if (a.type === "stylesheet" && (typeof r.media != "string" || matchMedia(r.media).matches !== !1) && (a.state.loading & 4) === 0) {
      if (a.instance === null) {
        var u = Vr(r.href), o = t.querySelector(
          Pl(u)
        );
        if (o) {
          t = o._p, t !== null && typeof t == "object" && typeof t.then == "function" && (e.count++, e = Wl.bind(e), t.then(e, e)), a.state.loading |= 4, a.instance = o, ft(o);
          return;
        }
        o = t.ownerDocument || t, r = bv(r), (u = Sn.get(u)) && Ed(r, u), o = o.createElement("link"), ft(o);
        var h = o;
        h._p = new Promise(function(p, S) {
          h.onload = p, h.onerror = S;
        }), Tt(o, "link", r), a.instance = o;
      }
      e.stylesheets === null && (e.stylesheets = /* @__PURE__ */ new Map()), e.stylesheets.set(a, t), (t = a.state.preload) && (a.state.loading & 3) === 0 && (e.count++, a = Wl.bind(e), t.addEventListener("load", a), t.addEventListener("error", a));
    }
  }
  var io = 0;
  function k2(e, t) {
    return e.stylesheets && e.count === 0 && ro(e, e.stylesheets), 0 < e.count || 0 < e.imgCount ? function(a) {
      var r = setTimeout(function() {
        if (e.stylesheets && ro(e, e.stylesheets), e.unsuspend) {
          var o = e.unsuspend;
          e.unsuspend = null, o();
        }
      }, 6e4 + t);
      0 < e.imgBytes && io === 0 && (io = 62500 * t2());
      var u = setTimeout(
        function() {
          if (e.waitingForImages = !1, e.count === 0 && (e.stylesheets && ro(e, e.stylesheets), e.unsuspend)) {
            var o = e.unsuspend;
            e.unsuspend = null, o();
          }
        },
        (e.imgBytes > io ? 50 : 800) + t
      );
      return e.unsuspend = a, function() {
        e.unsuspend = null, clearTimeout(r), clearTimeout(u);
      };
    } : null;
  }
  function zv(e) {
    if (e.count === 0 && (e.imgCount === 0 || !e.waitingForImages)) {
      if (e.stylesheets) ro(e, e.stylesheets);
      else if (e.unsuspend) {
        var t = e.unsuspend;
        e.unsuspend = null, t();
      }
    }
  }
  function Wl() {
    this.count--, zv(this);
  }
  function G2() {
    this.imgCount--, zv(this);
  }
  var ao = null;
  function ro(e, t) {
    e.stylesheets = null, e.unsuspend !== null && (e.count++, ao = /* @__PURE__ */ new Map(), t.forEach(V2, e), ao = null, Wl.call(e));
  }
  function V2(e, t) {
    if (!(t.state.loading & 4)) {
      var a = ao.get(e);
      if (a) var r = a.get(null);
      else {
        a = /* @__PURE__ */ new Map(), ao.set(e, a);
        for (var u = e.querySelectorAll(
          "link[data-precedence],style[data-precedence]"
        ), o = 0; o < u.length; o++) {
          var h = u[o];
          (h.nodeName === "LINK" || h.getAttribute("media") !== "not all") && (a.set(h.dataset.precedence, h), r = h);
        }
        r && a.set(null, r);
      }
      u = t.instance, h = u.getAttribute("data-precedence"), o = a.get(h) || r, o === r && a.set(null, u), a.set(h, u), this.count++, r = Wl.bind(this), u.addEventListener("load", r), u.addEventListener("error", r), o ? o.parentNode.insertBefore(u, o.nextSibling) : (e = e.nodeType === 9 ? e.head : e, e.insertBefore(u, e.firstChild)), t.state.loading |= 4;
    }
  }
  var qr = {
    $$typeof: Ge,
    Provider: null,
    Consumer: null,
    _currentValue: $e,
    _currentValue2: $e,
    _threadCount: 0
  };
  function B2(e, t, a, r, u, o, h, p, S) {
    this.tag = 1, this.containerInfo = e, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = -1, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = rc(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = rc(0), this.hiddenUpdates = rc(null), this.identifierPrefix = r, this.onUncaughtError = u, this.onCaughtError = o, this.onRecoverableError = h, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = S, this.transitionTypes = null, this.incompleteTransitions = /* @__PURE__ */ new Map();
  }
  function Av(e, t, a, r, u, o, h, p, S, M, C, L) {
    return e = new B2(
      e,
      t,
      a,
      h,
      S,
      M,
      C,
      L,
      p
    ), t = 1, o === !0 && (t |= 24), o = Ht(3, null, null, t), e.current = o, o.stateNode = e, t = Bc(), t.refCount++, e.pooledCache = t, t.refCount++, o.memoizedState = {
      element: r,
      isDehydrated: a,
      cache: t
    }, Yc(o), e;
  }
  function Mv(e) {
    return e ? (e = hr, e) : hr;
  }
  function Nv(e, t, a, r, u, o) {
    u = Mv(u), r.context === null ? r.context = u : r.pendingContext = u, r = $i(t), r.payload = { element: a }, o = o === void 0 ? null : o, o !== null && (r.callback = o), a = Li(e, r, t), a !== null && (Xt(a, e, t), Ol(a, e, t));
  }
  function Ov(e, t) {
    if (e = e.memoizedState, e !== null && e.dehydrated !== null) {
      var a = e.retryLane;
      e.retryLane = a !== 0 && a < t ? a : t;
    }
  }
  function Ad(e, t) {
    Ov(e, t), (e = e.alternate) && Ov(e, t);
  }
  function Rv(e) {
    if (e.tag === 13 || e.tag === 31) {
      var t = _a(e, 67108864);
      t !== null && Xt(t, e, 67108864), Ad(e, 67108864);
    }
  }
  function Cv(e) {
    if (e.tag === 13 || e.tag === 31) {
      var t = un();
      t = lc(t);
      var a = _a(e, t);
      a !== null && Xt(a, e, t), Ad(e, t);
    }
  }
  var Hr = !0;
  function q2(e, t, a, r) {
    var u = B.T;
    B.T = null;
    var o = ee.p;
    try {
      ee.p = 2, Md(e, t, a, r);
    } finally {
      ee.p = o, B.T = u;
    }
  }
  function H2(e, t, a, r) {
    var u = B.T;
    B.T = null;
    var o = ee.p;
    try {
      ee.p = 8, Md(e, t, a, r);
    } finally {
      ee.p = o, B.T = u;
    }
  }
  function Md(e, t, a, r) {
    if (Hr) {
      var u = Nd(r);
      if (u === null)
        od(
          e,
          t,
          r,
          lo,
          a
        ), Uv(e, r);
      else if (Y2(
        u,
        e,
        t,
        a,
        r
      ))
        r.stopPropagation();
      else if (Uv(e, r), t & 4 && -1 < j2.indexOf(e)) {
        for (; u !== null; ) {
          var o = nr(u);
          if (o !== null)
            switch (o.tag) {
              case 3:
                if (o = o.stateNode, o.current.memoizedState.isDehydrated) {
                  var h = ya(o.pendingLanes);
                  if (h !== 0) {
                    var p = o;
                    for (p.pendingLanes |= 2, p.entangledLanes |= 2; h; ) {
                      var S = 1 << 31 - en(h);
                      p.entanglements[1] |= S, h &= ~S;
                    }
                    Jn(o), (Ae & 6) === 0 && (Fu = Jt() + 500, Xl(0));
                  }
                }
                break;
              case 31:
              case 13:
                p = _a(o, 2), p !== null && Xt(p, o, 2), Ku(), Ad(o, 2);
            }
          if (o = Nd(r), o === null && od(
            e,
            t,
            r,
            lo,
            a
          ), o === u) break;
          u = o;
        }
        u !== null && r.stopPropagation();
      } else
        od(
          e,
          t,
          r,
          null,
          a
        );
    }
  }
  function Nd(e) {
    return e = hc(e), Od(e);
  }
  var lo = null;
  function Od(e) {
    if (lo = null, e = va(e), e !== null) {
      var t = f(e);
      if (t === null) e = null;
      else {
        var a = t.tag;
        if (a === 13) {
          if (e = d(t), e !== null) return e;
          e = null;
        } else if (a === 31) {
          if (e = m(t), e !== null) return e;
          e = null;
        } else if (a === 3) {
          if (t.stateNode.current.memoizedState.isDehydrated)
            return t.tag === 3 ? t.stateNode.containerInfo : null;
          e = null;
        } else t !== e && (e = null);
      }
    }
    return lo = e, null;
  }
  function Dv(e) {
    switch (e) {
      case "beforetoggle":
      case "cancel":
      case "click":
      case "close":
      case "contextmenu":
      case "copy":
      case "cut":
      case "auxclick":
      case "dblclick":
      case "dragend":
      case "dragstart":
      case "drop":
      case "focusin":
      case "focusout":
      case "input":
      case "invalid":
      case "keydown":
      case "keypress":
      case "keyup":
      case "mousedown":
      case "mouseup":
      case "paste":
      case "pause":
      case "play":
      case "pointercancel":
      case "pointerdown":
      case "pointerup":
      case "ratechange":
      case "reset":
      case "seeked":
      case "submit":
      case "toggle":
      case "touchcancel":
      case "touchend":
      case "touchstart":
      case "volumechange":
      case "change":
      case "selectionchange":
      case "textInput":
      case "compositionstart":
      case "compositionend":
      case "compositionupdate":
      case "beforeblur":
      case "afterblur":
      case "beforeinput":
      case "blur":
      case "fullscreenchange":
      case "fullscreenerror":
      case "focus":
      case "hashchange":
      case "popstate":
      case "select":
      case "selectstart":
        return 2;
      case "drag":
      case "dragenter":
      case "dragexit":
      case "dragleave":
      case "dragover":
      case "mousemove":
      case "mouseout":
      case "mouseover":
      case "pointermove":
      case "pointerout":
      case "pointerover":
      case "resize":
      case "scroll":
      case "touchmove":
      case "wheel":
      case "mouseenter":
      case "mouseleave":
      case "pointerenter":
      case "pointerleave":
        return 8;
      case "message":
        switch (tS()) {
          case vm:
            return 2;
          case bm:
            return 8;
          case Vs:
          case nS:
            return 32;
          case wm:
            return 268435456;
          default:
            return 32;
        }
      default:
        return 32;
    }
  }
  var Rd = !1, Ki = null, Qi = null, Zi = null, es = /* @__PURE__ */ new Map(), ts = /* @__PURE__ */ new Map(), Pi = [], j2 = "mousedown mouseup touchcancel touchend touchstart auxclick dblclick pointercancel pointerdown pointerup dragend dragstart drop compositionend compositionstart keydown keypress keyup input textInput copy cut paste click change contextmenu reset".split(
    " "
  );
  function Uv(e, t) {
    switch (e) {
      case "focusin":
      case "focusout":
        Ki = null;
        break;
      case "dragenter":
      case "dragleave":
        Qi = null;
        break;
      case "mouseover":
      case "mouseout":
        Zi = null;
        break;
      case "pointerover":
      case "pointerout":
        es.delete(t.pointerId);
        break;
      case "gotpointercapture":
      case "lostpointercapture":
        ts.delete(t.pointerId);
    }
  }
  function ns(e, t, a, r, u, o) {
    return e === null || e.nativeEvent !== o ? (e = {
      blockedOn: t,
      domEventName: a,
      eventSystemFlags: r,
      nativeEvent: o,
      targetContainers: [u]
    }, t !== null && (t = nr(t), t !== null && Rv(t)), e) : (e.eventSystemFlags |= r, t = e.targetContainers, u !== null && t.indexOf(u) === -1 && t.push(u), e);
  }
  function Y2(e, t, a, r, u) {
    switch (t) {
      case "focusin":
        return Ki = ns(
          Ki,
          e,
          t,
          a,
          r,
          u
        ), !0;
      case "dragenter":
        return Qi = ns(
          Qi,
          e,
          t,
          a,
          r,
          u
        ), !0;
      case "mouseover":
        return Zi = ns(
          Zi,
          e,
          t,
          a,
          r,
          u
        ), !0;
      case "pointerover":
        var o = u.pointerId;
        return es.set(
          o,
          ns(
            es.get(o) || null,
            e,
            t,
            a,
            r,
            u
          )
        ), !0;
      case "gotpointercapture":
        return o = u.pointerId, ts.set(
          o,
          ns(
            ts.get(o) || null,
            e,
            t,
            a,
            r,
            u
          )
        ), !0;
    }
    return !1;
  }
  function $v(e) {
    var t = va(e.target);
    if (t !== null) {
      var a = f(t);
      if (a !== null) {
        if (t = a.tag, t === 13) {
          if (t = d(a), t !== null) {
            e.blockedOn = t, Am(e.priority, function() {
              Cv(a);
            });
            return;
          }
        } else if (t === 31) {
          if (t = m(a), t !== null) {
            e.blockedOn = t, Am(e.priority, function() {
              Cv(a);
            });
            return;
          }
        } else if (t === 3 && a.stateNode.current.memoizedState.isDehydrated) {
          e.blockedOn = a.tag === 3 ? a.stateNode.containerInfo : null;
          return;
        }
      }
    }
    e.blockedOn = null;
  }
  function so(e) {
    if (e.blockedOn !== null) return !1;
    for (var t = e.targetContainers; 0 < t.length; ) {
      var a = Nd(e.nativeEvent);
      if (a === null) {
        a = e.nativeEvent;
        var r = new a.constructor(
          a.type,
          a
        );
        dc = r, a.target.dispatchEvent(r), dc = null;
      } else
        return t = nr(a), t !== null && Rv(t), e.blockedOn = a, !1;
      t.shift();
    }
    return !0;
  }
  function Lv(e, t, a) {
    so(e) && a.delete(t);
  }
  function F2() {
    Rd = !1, Ki !== null && so(Ki) && (Ki = null), Qi !== null && so(Qi) && (Qi = null), Zi !== null && so(Zi) && (Zi = null), es.forEach(Lv), ts.forEach(Lv);
  }
  function uo(e, t) {
    e.blockedOn === t && (e.blockedOn = null, Rd || (Rd = !0, i.unstable_scheduleCallback(
      i.unstable_NormalPriority,
      F2
    )));
  }
  var oo = null;
  function kv(e) {
    oo !== e && (oo = e, i.unstable_scheduleCallback(
      i.unstable_NormalPriority,
      function() {
        oo === e && (oo = null);
        for (var t = 0; t < e.length; t += 3) {
          var a = e[t], r = e[t + 1], u = e[t + 2];
          if (typeof r != "function") {
            if (Od(r || a) === null)
              continue;
            break;
          }
          var o = nr(a);
          o !== null && (e.splice(t, 3), t -= 3, df(
            o,
            {
              pending: !0,
              data: u,
              method: a.method,
              action: r
            },
            r,
            u
          ));
        }
      }
    ));
  }
  function jr(e) {
    function t(S) {
      return uo(S, e);
    }
    Ki !== null && uo(Ki, e), Qi !== null && uo(Qi, e), Zi !== null && uo(Zi, e), es.forEach(t), ts.forEach(t);
    for (var a = 0; a < Pi.length; a++) {
      var r = Pi[a];
      r.blockedOn === e && (r.blockedOn = null);
    }
    for (; 0 < Pi.length && (a = Pi[0], a.blockedOn === null); )
      $v(a), a.blockedOn === null && Pi.shift();
    if (a = (e.ownerDocument || e).$$reactFormReplay, a != null)
      for (r = 0; r < a.length; r += 3) {
        var u = a[r], o = a[r + 1], h = u[qt] || null;
        if (typeof o == "function")
          h || kv(a);
        else if (h) {
          var p = null;
          if (o && o.hasAttribute("formAction")) {
            if (u = o, h = o[qt] || null)
              p = h.formAction;
            else if (Od(u) !== null) continue;
          } else p = h.action;
          typeof p == "function" ? a[r + 1] = p : (a.splice(r, 3), r -= 3), kv(a);
        }
      }
  }
  function Gv() {
    function e(o) {
      o.canIntercept && o.info === "react-transition" && o.intercept({
        handler: function() {
          return new Promise(function(h) {
            return u = h;
          });
        },
        focusReset: "manual",
        scroll: "manual"
      });
    }
    function t() {
      u !== null && (u(), u = null), r || setTimeout(a, 20);
    }
    function a() {
      if (!r && !navigation.transition) {
        var o = navigation.currentEntry;
        o && o.url != null && navigation.navigate(o.url, {
          state: o.getState(),
          info: "react-transition",
          history: "replace"
        });
      }
    }
    if (typeof navigation == "object") {
      var r = !1, u = null;
      return navigation.addEventListener("navigate", e), navigation.addEventListener("navigatesuccess", t), navigation.addEventListener("navigateerror", t), setTimeout(a, 100), function() {
        r = !0, navigation.removeEventListener("navigate", e), navigation.removeEventListener("navigatesuccess", t), navigation.removeEventListener("navigateerror", t), u !== null && (u(), u = null);
      };
    }
  }
  function Cd(e) {
    this._internalRoot = e;
  }
  co.prototype.render = Cd.prototype.render = function(e) {
    var t = this._internalRoot;
    if (t === null) throw Error(s(409));
    var a = t.current, r = un();
    Nv(a, r, e, t, null, null);
  }, co.prototype.unmount = Cd.prototype.unmount = function() {
    var e = this._internalRoot;
    if (e !== null) {
      this._internalRoot = null;
      var t = e.containerInfo;
      Nv(e.current, 2, null, e, null, null), Ku(), t[tr] = null;
    }
  };
  function co(e) {
    this._internalRoot = e;
  }
  co.prototype.unstable_scheduleHydration = function(e) {
    if (e) {
      var t = zm();
      e = { blockedOn: null, target: e, priority: t };
      for (var a = 0; a < Pi.length && t !== 0 && t < Pi[a].priority; a++) ;
      Pi.splice(a, 0, e), a === 0 && $v(e);
    }
  };
  var Vv = n.version;
  if (Vv !== "19.3.1")
    throw Error(
      s(
        527,
        Vv,
        "19.3.1"
      )
    );
  ee.findDOMNode = function(e) {
    var t = e._reactInternals;
    if (t === void 0)
      throw typeof e.render == "function" ? Error(s(188)) : (e = Object.keys(e).join(","), Error(s(268, e)));
    return e = w(t), e = e !== null ? b(e) : null, e = e === null ? null : e.stateNode, e;
  };
  var X2 = {
    bundleType: 0,
    version: "19.3.1",
    rendererPackageName: "react-dom",
    currentDispatcherRef: B,
    reconcilerVersion: "19.3.1"
  };
  if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u") {
    var fo = __REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (!fo.isDisabled && fo.supportsFiber)
      try {
        cl = fo.inject(
          X2
        ), Wt = fo;
      } catch {
      }
  }
  return as.createRoot = function(e, t) {
    if (!c(e)) throw Error(s(299));
    var a = !1, r = "", u = Mg, o = Ng, h = Og;
    return t != null && (t.unstable_strictMode === !0 && (a = !0), t.identifierPrefix !== void 0 && (r = t.identifierPrefix), t.onUncaughtError !== void 0 && (u = t.onUncaughtError), t.onCaughtError !== void 0 && (o = t.onCaughtError), t.onRecoverableError !== void 0 && (h = t.onRecoverableError)), t = Av(
      e,
      1,
      !1,
      null,
      null,
      a,
      r,
      null,
      u,
      o,
      h,
      Gv
    ), e[tr] = t.current, ud(e), new Cd(t);
  }, as.hydrateRoot = function(e, t, a) {
    if (!c(e)) throw Error(s(299));
    var r = !1, u = "", o = Mg, h = Ng, p = Og, S = null;
    return a != null && (a.unstable_strictMode === !0 && (r = !0), a.identifierPrefix !== void 0 && (u = a.identifierPrefix), a.onUncaughtError !== void 0 && (o = a.onUncaughtError), a.onCaughtError !== void 0 && (h = a.onCaughtError), a.onRecoverableError !== void 0 && (p = a.onRecoverableError), a.formState !== void 0 && (S = a.formState)), t = Av(
      e,
      1,
      !0,
      t,
      a ?? null,
      r,
      u,
      S,
      o,
      h,
      p,
      Gv
    ), t.context = Mv(null), a = t.current, r = un(), r = lc(r), u = $i(r), u.callback = null, Li(a, u, r), a = r, t.current.lanes = a, dl(t, a), Jn(t), e[tr] = t.current, ud(e), new co(t);
  }, as.version = "19.3.1", as;
}
var Zv;
function a_() {
  if (Zv) return kd.exports;
  Zv = 1;
  function i() {
    if (!(typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u" || typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE != "function"))
      try {
        __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(i);
      } catch (n) {
        console.error(n);
      }
  }
  return i(), kd.exports = i_(), kd.exports;
}
var r_ = a_();
const Fr = [
  { id: "morning", label: "Morning", temperature: 0.3, height: 0.55, intensity: 0.7 },
  { id: "noon", label: "Noon", temperature: 0.7, height: 0.95, intensity: 0.9 },
  { id: "dusk", label: "Dusk", temperature: 0.06, height: 0.12, intensity: 0.66 },
  { id: "night", label: "Night", temperature: 1, height: 0.5, intensity: 0.32 }
], l_ = /* @__PURE__ */ new Set(["temperature", "height", "intensity"]), qd = [1900, 9500];
function oh(i) {
  return Math.round((qd[0] + (qd[1] - qd[0]) * i) / 50) * 50;
}
function Pv(i) {
  const n = Fr.find((l) => l.id === i);
  if (!n) throw new Error(`Unknown preset ${i}`);
  return n;
}
function hb(i) {
  return Math.min(1, Math.max(0, i));
}
function s_() {
  const i = Pv("morning");
  let n = {
    temperature: i.temperature,
    height: i.height,
    intensity: i.intensity,
    depth: 0.5,
    shadows: !0,
    occlusion: !0,
    gloss: !0,
    follow: !0,
    preset: "morning"
  };
  const l = /* @__PURE__ */ new Set(), s = (c) => {
    if (c !== n) {
      n = c;
      for (const f of [...l]) f();
    }
  };
  return {
    getState: () => n,
    subscribe(c) {
      return l.add(c), () => {
        l.delete(c);
      };
    },
    setValue(c, f) {
      const d = hb(Number.isFinite(f) ? f : n[c]);
      d !== n[c] && s({ ...n, [c]: d, preset: l_.has(c) ? null : n.preset });
    },
    toggle(c) {
      s({ ...n, [c]: !n[c] });
    },
    applyPreset(c) {
      const { temperature: f, height: d, intensity: m } = Pv(c);
      s({ ...n, temperature: f, height: d, intensity: m, preset: c });
    }
  };
}
const u_ = ["panel", "key", "slider", "switch", "knob"], o_ = { panel: 0, key: 1, slider: 2, switch: 3, knob: 4 }, Xh = 64, Ih = 16, c_ = Ih * 4, mb = 14, f_ = 15, d_ = {
  panel: { radius: 30, elevation: 8, bevel: 22 },
  key: { radius: 16, elevation: 12, bevel: 9 },
  // The slider record is its groove; the thumb rides in `extra`.
  slider: { radius: 0, elevation: -5, bevel: 3 },
  // The switch record is its recessed track; the knob rides in `extra`.
  switch: { radius: 0, elevation: -6, bevel: 4 },
  knob: { radius: 0, elevation: 22, bevel: 10 }
}, h_ = 12;
function m_(i, n) {
  switch (i) {
    case "slider":
      return [mb, 13, h_ / 2, 0];
    case "switch":
      return [Math.max(4, n.height / 2 - 4), 11, 4, 0];
    case "knob":
      return [Math.min(n.width, n.height) / 2 + 22, f_, 0, 0];
    default:
      return [0, 0, 0, 0];
  }
}
function p_(i, n) {
  let l = 0;
  for (const { kind: s, rect: c, state: f } of n) {
    if (l >= Xh) break;
    if (!(c.width > 0 && c.height > 0)) continue;
    const d = d_[s], m = c.width / 2, v = c.height / 2, w = d.radius > 0 ? Math.min(d.radius, m, v) : Math.min(m, v), b = m_(s, c), y = l * Ih;
    i[y] = c.x + m, i[y + 1] = c.y + v, i[y + 2] = m, i[y + 3] = v, i[y + 4] = o_[s], i[y + 5] = w, i[y + 6] = d.elevation, i[y + 7] = d.bevel, i[y + 8] = f.hover, i[y + 9] = f.press, i[y + 10] = f.value, i[y + 11] = f.active, i[y + 12] = b[0], i[y + 13] = b[1], i[y + 14] = b[2], i[y + 15] = b[3], l++;
  }
  return l;
}
function g_(i) {
  return u_.includes(i ?? "");
}
const Yo = "outline-hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-solid focus-visible:outline-[#ff5a14]", ul = "[text-shadow:0_1px_0_rgba(255,255,255,0.55)]", pb = `text-[11px] font-semibold uppercase tracking-[0.22em] text-[#6d675f] ${ul}`, Hd = 1e3;
function Fo(i) {
  return kt.useSyncExternalStore(i.subscribe, i.getState, i.getState);
}
function gb(i) {
  switch (i.key) {
    case "ArrowRight":
    case "ArrowUp":
      return 0.01;
    case "ArrowLeft":
    case "ArrowDown":
      return -0.01;
    case "PageUp":
      return 0.1;
    case "PageDown":
      return -0.1;
    case "Home":
      return "min";
    case "End":
      return "max";
    default:
      return null;
  }
}
function yb(i, n) {
  return n === "min" ? 0 : n === "max" ? 1 : hb(Math.round((i + n) * 100) / 100);
}
function jd({ title: i, children: n }) {
  const l = kt.useId();
  return /* @__PURE__ */ ie.jsxs("section", { "data-surface": "panel", "aria-labelledby": l, className: "relative rounded-[30px] px-6 pt-6 pb-8 sm:px-8", children: [
    /* @__PURE__ */ ie.jsx("h2", { id: l, className: `mb-6 ${pb}`, children: i }),
    typeof n == "function" ? n(l) : n
  ] });
}
function Yd({ store: i, control: n, label: l, readout: s }) {
  const c = Fo(i)[n], f = kt.useId();
  return /* @__PURE__ */ ie.jsxs("div", { className: "flex flex-col gap-1.5", children: [
    /* @__PURE__ */ ie.jsxs("div", { className: "flex items-baseline justify-between gap-4 text-[13px] font-medium text-[#45413b]", children: [
      /* @__PURE__ */ ie.jsx("label", { htmlFor: f, className: ul, children: l }),
      /* @__PURE__ */ ie.jsx("output", { htmlFor: f, className: `tabular-nums text-[#77716a] ${ul}`, children: s(c) })
    ] }),
    /* @__PURE__ */ ie.jsx(
      "input",
      {
        id: f,
        type: "range",
        min: 0,
        max: Hd,
        step: 1,
        value: Math.round(c * Hd),
        "aria-valuetext": s(c),
        "data-surface": "slider",
        "data-control": n,
        onChange: (d) => i.setValue(n, Number(d.currentTarget.value) / Hd),
        onKeyDown: (d) => {
          const m = gb(d);
          m !== null && (d.preventDefault(), i.setValue(n, yb(c, m)));
        },
        style: { "--thumb": `${mb * 2}px`, "--slider-pct": `${Math.round(c * 100)}%` },
        className: `block h-10 w-full cursor-pointer appearance-none rounded-full bg-transparent ${Yo}
          [&::-webkit-slider-runnable-track]:h-full [&::-webkit-slider-runnable-track]:bg-transparent
          [&::-webkit-slider-thumb]:size-(--thumb) [&::-webkit-slider-thumb]:mt-[calc((2.5rem-var(--thumb))/2)] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-transparent
          [&::-moz-range-track]:bg-transparent [&::-moz-range-thumb]:size-(--thumb) [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-transparent`
      }
    )
  ] });
}
function ho({ store: i, control: n, label: l }) {
  const s = Fo(i)[n], c = kt.useId();
  return /* @__PURE__ */ ie.jsxs("div", { className: "flex items-center justify-between gap-4", children: [
    /* @__PURE__ */ ie.jsx("label", { htmlFor: c, className: `cursor-pointer text-[13px] font-medium text-[#45413b] ${ul}`, children: l }),
    /* @__PURE__ */ ie.jsx(
      "button",
      {
        id: c,
        type: "button",
        role: "switch",
        "aria-checked": s,
        "data-surface": "switch",
        "data-control": n,
        onClick: () => i.toggle(n),
        className: `h-[30px] w-[56px] shrink-0 cursor-pointer rounded-full ${Yo}`
      }
    )
  ] });
}
const y_ = 1.5 * Math.PI;
function Jv(i) {
  const n = i.currentTarget.getBoundingClientRect(), l = i.clientX - (n.left + n.width / 2), s = i.clientY - (n.top + n.height / 2);
  return { angle: Math.atan2(l, -s), distance: Math.hypot(l, s) };
}
function v_({ store: i }) {
  const n = Fo(i).temperature, l = kt.useRef(null), s = kt.useId(), c = `${oh(n)} K`;
  return /* @__PURE__ */ ie.jsxs("div", { className: "flex flex-col items-center gap-1", children: [
    /* @__PURE__ */ ie.jsx("div", { className: "p-[34px]", children: /* @__PURE__ */ ie.jsx(
      "div",
      {
        role: "slider",
        tabIndex: 0,
        "aria-labelledby": s,
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": Math.round(n * 100),
        "aria-valuetext": `${oh(n)} kelvin`,
        "aria-orientation": "horizontal",
        "data-surface": "knob",
        "data-control": "temperature",
        style: { "--knob-angle": `${(-135 + n * 270).toFixed(2)}deg` },
        className: `size-[136px] cursor-grab touch-none rounded-full active:cursor-grabbing ${Yo}`,
        onKeyDown: (f) => {
          const d = gb(f);
          d !== null && (f.preventDefault(), i.setValue("temperature", yb(n, d)));
        },
        onPointerDown: (f) => {
          f.currentTarget.setPointerCapture(f.pointerId), l.current = { pointer: f.pointerId, angle: Jv(f).angle };
        },
        onPointerMove: (f) => {
          const d = l.current;
          if (!d || d.pointer !== f.pointerId) return;
          const { angle: m, distance: v } = Jv(f);
          if (v < 14) return;
          let w = m - d.angle;
          w > Math.PI && (w -= 2 * Math.PI), w < -Math.PI && (w += 2 * Math.PI), d.angle = m, i.setValue("temperature", i.getState().temperature + w / y_);
        },
        onPointerUp: () => {
          l.current = null;
        },
        onPointerCancel: () => {
          l.current = null;
        }
      }
    ) }),
    /* @__PURE__ */ ie.jsx("output", { className: `text-[15px] font-semibold tabular-nums text-[#45413b] ${ul}`, children: c }),
    /* @__PURE__ */ ie.jsx("span", { id: s, className: pb, children: "Temperature" })
  ] });
}
function b_({ id: i }) {
  const n = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" };
  return /* @__PURE__ */ ie.jsxs("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", className: "size-6", children: [
    i === "morning" && /* @__PURE__ */ ie.jsxs("g", { ...n, children: [
      /* @__PURE__ */ ie.jsx("path", { d: "M5 17a7 7 0 0 1 14 0" }),
      /* @__PURE__ */ ie.jsx("path", { d: "M3 20h18M12 3v4M9.5 5.5 12 3l2.5 2.5" })
    ] }),
    i === "noon" && /* @__PURE__ */ ie.jsxs("g", { ...n, children: [
      /* @__PURE__ */ ie.jsx("circle", { cx: "12", cy: "12", r: "4" }),
      /* @__PURE__ */ ie.jsx("path", { d: "M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" })
    ] }),
    i === "dusk" && /* @__PURE__ */ ie.jsxs("g", { ...n, children: [
      /* @__PURE__ */ ie.jsx("path", { d: "M5 17a7 7 0 0 1 14 0" }),
      /* @__PURE__ */ ie.jsx("path", { d: "M3 20h18M12 3v4M9.5 4.5 12 7l2.5-2.5" })
    ] }),
    i === "night" && /* @__PURE__ */ ie.jsx("g", { ...n, children: /* @__PURE__ */ ie.jsx("path", { d: "M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z" }) })
  ] });
}
function w_(i) {
  return i.key === "ArrowRight" || i.key === "ArrowDown" ? 1 : i.key === "ArrowLeft" || i.key === "ArrowUp" ? -1 : 0;
}
function S_({ store: i, labelledBy: n }) {
  const l = Fo(i).preset, s = kt.useRef([]), c = Math.max(0, Fr.findIndex((f) => f.id === l));
  return /* @__PURE__ */ ie.jsx("div", { role: "radiogroup", "aria-labelledby": n, className: "grid grid-cols-2 gap-4 sm:grid-cols-4", children: Fr.map((f, d) => /* @__PURE__ */ ie.jsx(
    "button",
    {
      ref: (m) => {
        s.current[d] = m;
      },
      type: "button",
      role: "radio",
      "aria-checked": l === f.id,
      tabIndex: d === c ? 0 : -1,
      "data-surface": "key",
      "data-control": f.id,
      onClick: () => i.applyPreset(f.id),
      onKeyDown: (m) => {
        var b;
        const v = w_(m);
        if (!v) return;
        m.preventDefault();
        const w = (d + v + Fr.length) % Fr.length;
        i.applyPreset(Fr[w].id), (b = s.current[w]) == null || b.focus();
      },
      className: `group flex h-[88px] cursor-pointer flex-col items-center justify-end gap-2 rounded-[16px] pb-4 text-[#4a463f] ${Yo}`,
      children: /* @__PURE__ */ ie.jsxs("span", { className: `flex flex-col items-center gap-2 transition-transform duration-100 group-active:translate-y-px group-active:scale-[0.97] ${ul}`, children: [
        /* @__PURE__ */ ie.jsx(b_, { id: f.id }),
        /* @__PURE__ */ ie.jsx("span", { className: "text-[11px] font-semibold uppercase tracking-[0.16em]", children: f.label })
      ] })
    },
    f.id
  )) });
}
const Fd = (i) => `${Math.round(i * 100)}%`;
function __({ store: i }) {
  return /* @__PURE__ */ ie.jsxs("div", { className: "relative mx-auto flex w-full max-w-[600px] flex-col gap-10 px-4 py-14 sm:px-8 sm:py-20", children: [
    /* @__PURE__ */ ie.jsx(jd, { title: "Lamp", children: /* @__PURE__ */ ie.jsxs("div", { className: "flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8", children: [
      /* @__PURE__ */ ie.jsx(v_, { store: i }),
      /* @__PURE__ */ ie.jsxs("div", { className: "flex w-full flex-1 flex-col gap-6", children: [
        /* @__PURE__ */ ie.jsx(Yd, { store: i, control: "height", label: "Height", readout: Fd }),
        /* @__PURE__ */ ie.jsx(Yd, { store: i, control: "intensity", label: "Intensity", readout: Fd }),
        /* @__PURE__ */ ie.jsx(ho, { store: i, control: "follow", label: "Follow pointer" })
      ] })
    ] }) }),
    /* @__PURE__ */ ie.jsx(jd, { title: "Presets", children: (n) => /* @__PURE__ */ ie.jsx(S_, { store: i, labelledBy: n }) }),
    /* @__PURE__ */ ie.jsx(jd, { title: "Surface", children: /* @__PURE__ */ ie.jsxs("div", { className: "flex flex-col gap-6", children: [
      /* @__PURE__ */ ie.jsx(ho, { store: i, control: "shadows", label: "Shadows" }),
      /* @__PURE__ */ ie.jsx(ho, { store: i, control: "occlusion", label: "Occlusion" }),
      /* @__PURE__ */ ie.jsx(ho, { store: i, control: "gloss", label: "Gloss" }),
      /* @__PURE__ */ ie.jsx(Yd, { store: i, control: "depth", label: "Depth", readout: Fd })
    ] }) })
  ] });
}
var mo = { exports: {} }, Wv;
function x_() {
  if (Wv) return mo.exports;
  Wv = 1;
  function i() {
  }
  return i.prototype = {
    on: function(n, l, s) {
      var c = this.e || (this.e = {});
      return (c[n] || (c[n] = [])).push({
        fn: l,
        ctx: s
      }), this;
    },
    once: function(n, l, s) {
      var c = this;
      function f() {
        c.off(n, f), l.apply(s, arguments);
      }
      return f._ = l, this.on(n, f, s);
    },
    emit: function(n) {
      var l = [].slice.call(arguments, 1), s = ((this.e || (this.e = {}))[n] || []).slice(), c = 0, f = s.length;
      for (c; c < f; c++)
        s[c].fn.apply(s[c].ctx, l);
      return this;
    },
    off: function(n, l) {
      var s = this.e || (this.e = {}), c = s[n], f = [];
      if (c && l)
        for (var d = 0, m = c.length; d < m; d++)
          c[d].fn !== l && c[d].fn._ !== l && f.push(c[d]);
      return f.length ? s[n] = f : delete s[n], this;
    }
  }, mo.exports = i, mo.exports.TinyEmitter = i, mo.exports;
}
var E_ = x_(), vb = class {
  constructor() {
    this.emitter = new E_.TinyEmitter();
  }
  on(i, n) {
    return this.emitter.on(i, n), () => this.off(i, n);
  }
  once(i, n) {
    this.emitter.once(i, n);
  }
  off(i, n) {
    this.emitter.off(i, n);
  }
  emit(i, n) {
    this.emitter.emit(i, n);
  }
}, ch = "3.1.1", ms = () => typeof window < "u", bb = class {
  constructor() {
    this._listeners = /* @__PURE__ */ new Map();
  }
  _subscribe(i, n, l) {
    let s = this._listeners.get(i);
    s || this._listeners.set(i, s = /* @__PURE__ */ new Set());
    const c = { callback: n, once: l };
    return s.add(c), () => {
      s.delete(c), !s.size && this._listeners.get(i) === s && this._listeners.delete(i);
    };
  }
  on(i, n) {
    return this._subscribe(i, n, !1);
  }
  once(i, n) {
    this._subscribe(i, n, !0);
  }
  off(i, n) {
    const l = this._listeners.get(i);
    if (l) {
      for (const s of l)
        (!n || s.callback === n) && l.delete(s);
      l.size || this._listeners.delete(i);
    }
  }
  emit(i, n) {
    const l = this._listeners.get(i);
    if (!l) return;
    const s = [];
    for (const c of [...l])
      if (l.has(c)) {
        c.once && l.delete(c);
        try {
          c.callback(n);
        } catch (f) {
          s.push(f);
        }
      }
    if (!l.size && this._listeners.get(i) === l && this._listeners.delete(i), s.length) throw s[0];
  }
}, Wi = (i) => !!i && i !== "none" && i !== "normal", T_ = (i) => Wi(i.transform) || Wi(i.translate) || Wi(i.rotate) || Wi(i.scale) || Wi(i.perspective) || Wi(i.filter) || Wi(i.backdropFilter) || /paint|layout|strict|content/.test(i.contain ?? "") || /transform|translate|rotate|scale|perspective|filter/.test(i.willChange ?? "") || Wi(i.containerType) || i.contentVisibility === "auto", z_ = (i) => i.assignedSlot ?? i.parentElement ?? (i.getRootNode().host || null), wb = (i) => {
  var s;
  const n = (s = i.ownerDocument) == null ? void 0 : s.defaultView;
  if (!n) return !1;
  let l = !1;
  for (let c = i; c; c = z_(c)) {
    const f = n.getComputedStyle(c);
    f.display !== "contents" && (l && T_(f) && (l = !1), !l && f.position === "fixed" && (l = !0));
  }
  return l;
}, Lt = {
  REFRESH: "refresh",
  OBSERVE: "observe",
  SCROLL: "scroll",
  VIEWPORT_RESIZE: "viewportResize"
}, po = () => new DOMException("Measurement canceled", "AbortError"), A_ = (i, n) => i.top === n.top && i.left === n.left && i.width === n.width && i.height === n.height, Xd = (i, n) => i.space === n.space && A_(i.bounds, n.bounds), M_ = { scrollX: 0, scrollY: 0 }, N_ = () => ms() ? { scrollX: window.scrollX, scrollY: window.scrollY } : { scrollX: 0, scrollY: 0 }, O_ = (i) => {
  if (!ms()) return () => {
  };
  const n = () => i({ scrollX: window.scrollX, scrollY: window.scrollY });
  return window.addEventListener("scroll", n, { passive: !0 }), () => window.removeEventListener("scroll", n);
}, R_ = class extends bb {
  constructor(i) {
    super(), this._targets = /* @__PURE__ */ new Map(), this._observers = /* @__PURE__ */ new Map(), this._roots = /* @__PURE__ */ new WeakMap(), this._nextRoot = 0, this._initialized = !1, this._resizeObserver = null, this._viewportHost = null, this._viewportProbes = /* @__PURE__ */ new Map(), this._viewportSubscriptions = /* @__PURE__ */ new Set(), this._pending = /* @__PURE__ */ new Map(), this._requests = /* @__PURE__ */ new Set(), this._frameId = null, this._flushing = !1, this._generation = 0, this._scrollState = { scrollX: 0, scrollY: 0 }, this._handleResize = null, this._scrollUnsubscribe = null, this._autoUpdate = (i == null ? void 0 : i.autoUpdate) ?? !0, this._scrollGetter = (i == null ? void 0 : i.scrollGetter) ?? N_, this._scrollListener = (i == null ? void 0 : i.scrollListener) ?? O_;
  }
  _computeWindowBounds() {
    return {
      x: 0,
      y: 0,
      top: 0,
      right: window.innerWidth,
      bottom: window.innerHeight,
      left: 0,
      width: window.innerWidth,
      height: window.innerHeight
    };
  }
  /** Measure in the element's stable space; see Snapshot. */
  _computeSnapshot(i, n) {
    const l = wb(i) ? "viewport" : "document", { scrollX: s, scrollY: c } = l === "document" ? n : M_;
    return { bounds: this._offset(i.getBoundingClientRect(), s, c), space: l };
  }
  _offset(i, n, l) {
    return {
      x: i.x + n,
      y: i.y + l,
      top: i.top + l,
      right: i.right + n,
      bottom: i.bottom + l,
      left: i.left + n,
      width: i.width,
      height: i.height
    };
  }
  /** Cached viewport dimensions; undefined until the first scheduled update. Never reads layout. */
  get windowSize() {
    var i, n;
    return (n = (i = this._targets.get(window)) == null ? void 0 : i.snapshot) == null ? void 0 : n.bounds;
  }
  /** Cache-only window and CSS viewport dimensions. Undefined until measured; safe during SSR. */
  get viewport() {
    return this._viewportSnapshot;
  }
  /**
   * Subscribe without reading layout or invoking the listener synchronously.
   * A ready snapshot arrives in a microtask; otherwise init() supplies the
   * initial measurement. Later changes share the existing viewport read queue.
   * Disposing a handle leaves the instance's shared viewport cache and probes intact.
   */
  trackViewport(i) {
    const n = this._createSubscription(
      this._viewportSubscriptions,
      i,
      () => this._viewportSnapshot,
      (s) => s
    ), l = () => n.controller.signal.aborted ? void 0 : this._viewportSnapshot;
    return {
      get viewport() {
        return l();
      },
      refresh: () => this._enqueueMeasurement(
        window,
        n.controller.signal,
        !0,
        (s, c, f) => f
      ),
      dispose: n.dispose
    };
  }
  /** Shared registration, cached initial delivery, and cancellation for bounds and viewport handles. */
  _createSubscription(i, n, l, s, c) {
    const f = new AbortController(), d = {
      listener: n,
      controller: f,
      project: s,
      dispose: () => {
        f.signal.aborted || (f.abort(), i.delete(d), c == null || c());
      }
    };
    return i.add(d), l() && queueMicrotask(() => {
      if (f.signal.aborted || d.lastDelivered) return;
      const m = l();
      m && this._deliver(d, m);
    }), d;
  }
  _attachViewportProbes() {
    var s;
    if (this._viewportHost) return;
    const i = ["svh", "lvh", "dvh"].filter((c) => {
      var f;
      return (f = window.CSS) == null ? void 0 : f.supports("height", `100${c}`);
    });
    if (!i.length) return;
    const n = document.createElement("div");
    n.setAttribute("aria-hidden", "true"), n.style.cssText = "all: initial !important; position: fixed !important; top: 0 !important; left: 0 !important; width: 0 !important; height: 0 !important; display: block !important; overflow: hidden !important; visibility: hidden !important; pointer-events: none !important; contain: strict !important;";
    const l = n.attachShadow({ mode: "closed" });
    for (const c of i) {
      const f = document.createElement("div");
      f.style.cssText = `all: initial; position: absolute; top: 0; left: 0; display: block; width: 1px; height: 100${c};`, l.append(f), this._viewportProbes.set(f, c), (s = this._resizeObserver) == null || s.observe(f);
    }
    document.documentElement.append(n), this._viewportHost = n;
  }
  _readViewport(i) {
    const n = { svh: void 0, lvh: void 0, dvh: void 0 };
    for (const [c, f] of this._viewportProbes)
      n[f] = c.getBoundingClientRect().height;
    const l = { width: i.width, height: i.height, ...n }, s = this._viewportSnapshot;
    (!s || s.width !== l.width || s.height !== l.height || s.svh !== l.svh || s.lvh !== l.lvh || s.dvh !== l.dvh) && (this._viewportSnapshot = l);
  }
  /**
   * Convert a snapshot from its stable space into the requested one with the given scroll.
   * Window bounds are viewport dimensions in either space.
   */
  _inSpace(i, n, l = "document", s = this._scrollState) {
    const { bounds: c, space: f } = n;
    return i instanceof Window || f === l ? c : l === "viewport" ? this._toViewportBounds(c, s) : this._offset(c, s.scrollX, s.scrollY);
  }
  _captureScroll() {
    return this._scrollState = this._scrollGetter(), { ...this._scrollState };
  }
  /**
   * Request fresh bounds, never a previously cached measurement.
   * Requests arriving before a flush share one read per element. Arrays preserve
   * input order and duplicates. All caches are populated before delivery.
   * Uses an on-demand animation frame, or waits for update() when autoUpdate is false.
   * An initial ResizeObserver delivery can also fulfill queued requests for its targets.
   * Does not register an observer. Rejects on signal abort or dispose().
   * Deferred batching reduces forced layout; it cannot guarantee layout is clean.
   */
  measure(i, n, l) {
    const { signal: s, space: c } = n ?? {};
    return this._enqueueMeasurement(
      i,
      s,
      !1,
      (f, d) => this._inSpace(i, f, c, d),
      l
    );
  }
  /** Cancel one client's requests, including requests already being delivered in this batch. */
  cancelRequests(i) {
    for (const n of this._requests)
      n.owner === i && n.reject(po());
  }
  measureSync(i, n) {
    const l = Array.isArray(i) ? i : [i], s = this._captureScroll(), c = this._readBatch(l, s), f = l.map((d) => this._inSpace(d, c.get(d), n == null ? void 0 : n.space, s));
    return Array.isArray(i) ? f : f[0];
  }
  /**
   * Subscribe to initial bounds and later changes without a synchronous geometry read.
   * New elements use the shared ResizeObserver's initial delivery, including with
   * autoUpdate:false. Hidden/zero-size elements may remain pending until reported.
   * Already-tracked elements share ownership; a ready snapshot is delivered to the
   * new listener in a microtask. Subsequent changes use the update() queue.
   * The returned handle exposes a cache-only snapshot, refresh(), and idempotent dispose().
   * Document space is the default. Viewport snapshots do not themselves subscribe to scroll.
   */
  track(i, n, l) {
    var w;
    let s = this._targets.get(i);
    s != null && s.subscriptions || (s = { subscriptions: /* @__PURE__ */ new Set(), awaitingInitial: !0 }, this._targets.set(i, s), (w = this._resizeObserver) == null || w.observe(i));
    const c = s.subscriptions, f = l == null ? void 0 : l.space, d = (b, y) => this._inSpace(i, b, f, y), m = this._createSubscription(
      c,
      n,
      () => s.awaitingInitial ? void 0 : s.snapshot,
      d,
      () => {
        var y;
        if (c.size || this._targets.get(i) !== s) return;
        (y = this._resizeObserver) == null || y.unobserve(i), this._targets.delete(i);
        const b = this._pending.get(i);
        b && (b.automatic = !1, b.requests.size || this._pending.delete(i)), this._cancelIdleFrame();
      }
    ), v = () => {
      var y;
      if (m.controller.signal.aborted) return;
      const b = (y = this._targets.get(i)) == null ? void 0 : y.snapshot;
      return b && d(b, this._scrollState);
    };
    return {
      get bounds() {
        return v();
      },
      refresh: () => this._enqueueMeasurement(i, m.controller.signal, !0, d),
      dispose: m.dispose
    };
  }
  _enqueue(i) {
    let n = this._pending.get(i);
    return n || (n = { automatic: !1, requests: /* @__PURE__ */ new Set() }, this._pending.set(i, n)), n;
  }
  _enqueueMeasurement(i, n, l, s, c) {
    return n != null && n.aborted ? Promise.reject(n.reason ?? po()) : new Promise((f, d) => {
      const m = this._enqueue(i), v = () => {
        this._requests.delete(w), m.requests.delete(w), n == null || n.removeEventListener("abort", b), !m.automatic && !m.requests.size && this._pending.get(i) === m && (this._pending.delete(i), this._cancelIdleFrame());
      }, w = {
        owner: c,
        forceNotify: l,
        resolve: (y, x, O) => {
          v(), f(s(y, x, O));
        },
        reject: (y) => {
          v(), d(y);
        }
      }, b = () => w.reject((n == null ? void 0 : n.reason) ?? po());
      this._requests.add(w), m.requests.add(w), n == null || n.addEventListener("abort", b, { once: !0 }), this._scheduleUpdate();
    });
  }
  _scheduleUpdate() {
    !this._autoUpdate || this._frameId !== null || !this._pending.size || this._flushing || (this._frameId = requestAnimationFrame(() => {
      this._frameId = null, this.update();
    }));
  }
  _cancelIdleFrame() {
    !this._pending.size && this._frameId !== null && (cancelAnimationFrame(this._frameId), this._frameId = null);
  }
  /**
   * Synchronously flush queued measurements and deliver listeners after all reads.
   * Does nothing when idle; never scans all tracked elements just because a ticker ran.
   * Requests made during delivery wait for the next update. Promise continuations run
   * later as microtasks. Cancels a redundant automatic frame when called manually.
   * Initial observer delivery remains independent of this driver in both modes.
   *
   * @warning This is the actual DOM read phase and MAY FORCE STYLE/LAYOUT if dirty.
   * With autoUpdate:false, call it from your ticker's read phase before DOM writes.
   */
  update() {
    if (this._flushing) return;
    this._frameId !== null && cancelAnimationFrame(this._frameId), this._frameId = null;
    const i = this._pending;
    this._pending = /* @__PURE__ */ new Map(), this._flush(i);
  }
  /** Batch snapshots are captured once; delivery never re-reads target state that callbacks may change. */
  _readBatch(i, n) {
    const l = /* @__PURE__ */ new Map();
    for (const s of new Set(i)) {
      let c = this._targets.get(s);
      c || this._targets.set(s, c = {});
      const f = s instanceof Window ? { bounds: this._computeWindowBounds(), space: "viewport" } : this._computeSnapshot(s, n), d = c.snapshot, m = d && Xd(d, f) ? d : f;
      c.snapshot = m, s instanceof Window && this._readViewport(m.bounds), l.set(s, m);
    }
    return l;
  }
  _deliver(i, n, l = this._scrollState) {
    var s;
    i.lastDelivered = n, (s = i.listener) == null || s.call(i, i.project(n, l));
  }
  _flush(i) {
    var s;
    if (!i.size) return;
    this._flushing = !0;
    const n = this._generation, l = this._captureScroll();
    try {
      const c = this._readBatch(i.keys(), l), f = [...i].map(([b, y]) => {
        const x = c.get(b), O = this._targets.get(b);
        O.awaitingInitial = !1;
        const D = O.lastNotified, j = [...y.requests].some((P) => P.forceNotify), G = !D || !Xd(D, x), X = /* @__PURE__ */ new Set();
        for (const P of y.requests) P.owner && X.add(P.owner);
        return {
          target: b,
          pending: y,
          snapshot: x,
          force: j,
          changed: G,
          state: O,
          owners: X,
          subscriptions: [...O.subscriptions ?? []]
        };
      }), d = [], m = this._viewportSnapshot, v = [...this._viewportSubscriptions], w = [...((s = i.get(window)) == null ? void 0 : s.requests) ?? []].some((b) => b.forceNotify);
      if (i.has(window) && m && m !== this._lastNotifiedViewport) {
        this._lastNotifiedViewport = m;
        try {
          this.emit(Lt.VIEWPORT_RESIZE, m);
        } catch (b) {
          d.push(b);
        }
      }
      if (i.has(window) && m)
        for (const b of v) {
          if (n !== this._generation) break;
          if (!(b.controller.signal.aborted || !w && b.lastDelivered === m))
            try {
              this._deliver(b, m);
            } catch (y) {
              d.push(y);
            }
        }
      for (const b of f) {
        if (n !== this._generation) break;
        const { target: y, pending: x, snapshot: O, force: D, changed: j, state: G, owners: X, subscriptions: P } = b;
        for (const ue of P)
          if (!ue.controller.signal.aborted && !(!D && ue.lastDelivered && Xd(ue.lastDelivered, O)))
            try {
              this._deliver(ue, O, l);
            } catch (Ee) {
              d.push(Ee);
            }
        if (n !== this._generation) break;
        const de = this._targets.get(y);
        if ((j || D) && (!de || de === G)) {
          G.lastNotified = O;
          try {
            this.emit(Lt.REFRESH, {
              owners: X,
              target: y,
              rect: this._inSpace(y, O, "viewport", l)
            });
          } catch (ue) {
            d.push(ue);
          }
        }
        for (const ue of [...x.requests])
          this._requests.has(ue) && ue.resolve(O, l, m);
      }
      if (d.length) throw d[0];
    } catch (c) {
      for (const f of i.values())
        for (const d of [...f.requests]) d.reject(c);
      throw c;
    } finally {
      this._flushing = !1, this._scheduleUpdate();
    }
  }
  /** Attach the shared observers and browser listeners. Idempotent; safe to reinitialize after dispose(). */
  init() {
    this._initialized || (this._initialized = !0, this._attachResizeObserver(), this._attachViewportProbes(), this._attachResizeListener(), this.attachScrollListener(), this._enqueue(window).automatic = !0, this._scheduleUpdate());
  }
  getConfigKey(i) {
    const { root: n, rootMargin: l, threshold: s } = i;
    return n && !this._roots.has(n) && this._roots.set(n, ++this._nextRoot), JSON.stringify({
      root: n ? this._roots.get(n) : 0,
      rootMargin: l || "0px",
      threshold: Array.isArray(s) ? [...s].sort((c, f) => c - f) : [s ?? 0]
    });
  }
  /** Each observation owns one reference; no native observer escapes the engine. */
  observe(i, n, l, s) {
    const c = this.getConfigKey(n);
    let f = this._observers.get(c);
    if (!f) {
      const x = /* @__PURE__ */ new Map(), O = /* @__PURE__ */ new Map();
      f = { observer: new IntersectionObserver((j) => {
        var X, P;
        const G = [];
        for (const de of j) {
          if (!x.has(de.target)) continue;
          O.set(de.target, de);
          const ue = [...x.get(de.target) ?? []];
          try {
            this.emit(Lt.OBSERVE, {
              entry: de,
              owners: new Set(ue.map(([, Ee]) => Ee.owner))
            });
          } catch (Ee) {
            G.push(Ee);
          }
          for (const [Ee, Me] of ue)
            if ((X = x.get(de.target)) != null && X.has(Ee)) {
              Me.lastDelivered = de;
              try {
                (P = Me.notify) == null || P.call(Me, de);
              } catch (se) {
                G.push(se);
              }
            }
        }
        if (G.length) throw G[0];
      }, n), targets: x, entries: O }, this._observers.set(c, f);
    }
    const { observer: d, targets: m, entries: v } = f;
    let w = m.get(i);
    w || (w = /* @__PURE__ */ new Map(), m.set(i, w), d.observe(i));
    const b = () => {
      w.delete(b) && (w.size || (m.delete(i), v.delete(i), d.unobserve(i)), m.size || (d.disconnect(), this._observers.delete(c)));
    }, y = { owner: l, notify: s };
    return w.set(b, y), v.has(i) && queueMicrotask(() => {
      if (!w.has(b) || y.lastDelivered) return;
      const x = v.get(i);
      if (x) {
        y.lastDelivered = x;
        try {
          this.emit(Lt.OBSERVE, { entry: x, owners: /* @__PURE__ */ new Set([l]) });
        } finally {
          w.has(b) && (s == null || s(x));
        }
      }
    }), b;
  }
  _disposeIntersectionObservers() {
    for (const i of this._observers.values())
      for (const n of i.targets.values())
        for (const l of [...n.keys()]) l();
    this._observers.clear();
  }
  _attachResizeObserver() {
    if (this._resizeObserver) return;
    const i = new ResizeObserver((n) => {
      var s;
      if (this._resizeObserver !== i) return;
      const l = /* @__PURE__ */ new Map();
      for (const { target: c } of n) {
        const f = this._viewportProbes.get(c);
        if (f) {
          ((s = this._viewportSnapshot) == null ? void 0 : s[f]) === void 0 ? l.has(window) || (l.set(window, this._pending.get(window) ?? { automatic: !0, requests: /* @__PURE__ */ new Set() }), this._pending.delete(window)) : this._enqueue(window).automatic = !0;
          continue;
        }
        const d = this._targets.get(c);
        if (d != null && d.subscriptions)
          if (d.awaitingInitial) {
            if (l.has(c)) continue;
            l.set(c, this._pending.get(c) ?? { automatic: !0, requests: /* @__PURE__ */ new Set() }), this._pending.delete(c);
          } else
            this._enqueue(c).automatic = !0;
      }
      this._cancelIdleFrame(), this._flush(l), this._scheduleUpdate();
    });
    this._resizeObserver = i;
    for (const [n, l] of this._targets)
      l.subscriptions && i.observe(n);
  }
  _attachResizeListener() {
    this._handleResize || (this._handleResize = () => {
      this._enqueue(window).automatic = !0;
      for (const [i, n] of this._targets)
        n.subscriptions ? n.awaitingInitial || (this._enqueue(i).automatic = !0) : i !== window && this._targets.delete(i);
      this._scheduleUpdate();
    }, window.addEventListener("resize", this._handleResize));
  }
  _detachResizeListener() {
    this._handleResize && (window.removeEventListener("resize", this._handleResize), this._handleResize = null);
  }
  /** Attach the configured scroll source once. Normally called by init(). */
  attachScrollListener() {
    this._scrollUnsubscribe || (this._scrollState = this._scrollGetter(), this._scrollUnsubscribe = this._scrollListener((i) => {
      this._scrollState = i, this.emit(Lt.SCROLL, i);
    }));
  }
  /** Replace the scroll source and subscription, for example when integrating Lenis. */
  setScrollHandlers(i, n) {
    this._detachScrollListener(), this._scrollGetter = i, this._scrollListener = n, this.attachScrollListener();
  }
  _detachScrollListener() {
    var i;
    (i = this._scrollUnsubscribe) == null || i.call(this), this._scrollUnsubscribe = null;
  }
  _toViewportBounds(i, n = this._scrollState) {
    const { scrollX: l, scrollY: s } = n;
    return {
      x: i.x - l,
      y: i.y - s,
      top: i.top - s,
      right: i.right - l,
      bottom: i.bottom - s,
      left: i.left - l,
      width: i.width,
      height: i.height
    };
  }
  /** Current scroll offsets from the configured scroll source; no geometry read. */
  get scroll() {
    return this._scrollState;
  }
  /**
   * Disconnect observers, invalidate every tracking handle, cancel scheduled frames,
   * reject outstanding measurements/refreshes with AbortError, and clear caches.
   * Existing event subscriptions are owned by their callers; unsubscribe them separately.
   */
  dispose() {
    var i, n;
    this._initialized = !1, this._generation++;
    for (const l of this._viewportSubscriptions) l.controller.abort();
    this._viewportSubscriptions.clear(), this._frameId !== null && cancelAnimationFrame(this._frameId), this._frameId = null, (i = this._resizeObserver) == null || i.disconnect(), this._resizeObserver = null, (n = this._viewportHost) == null || n.remove(), this._viewportHost = null, this._viewportProbes.clear(), this._viewportSnapshot = void 0, this._lastNotifiedViewport = void 0;
    for (const l of this._targets.values())
      for (const s of l.subscriptions ?? []) s.controller.abort();
    for (const l of [...this._requests]) l.reject(po());
    this._pending.clear(), this._disposeIntersectionObservers(), this._detachResizeListener(), this._detachScrollListener(), this._targets.clear();
  }
}, fh = 6, e0 = /* @__PURE__ */ Symbol.for("@joycostudio/metri/runtime");
function C_() {
  try {
    return !1;
  } catch {
    return !0;
  }
}
function D_(i, n) {
  const l = new R_(i);
  let s = 0;
  const c = {
    protocol: fh,
    version: ch,
    autoUpdate: i.autoUpdate ?? !0,
    scrollGetter: i.scrollGetter,
    scrollListener: i.scrollListener,
    acquire() {
      s++;
      let f = !1;
      return {
        engine: l,
        setScrollHandlers(d, m) {
          if (!(c.scrollGetter === d && c.scrollListener === m)) {
            if (s > 1)
              throw new Error(
                "Cannot change a shared Metri scroll source while other clients are attached. Configure it before sharing, or use shared: false."
              );
            c.scrollGetter = d, c.scrollListener = m, l.setScrollHandlers(d, m);
          }
        },
        release() {
          f || (f = !0, !--s && (n.runtimes.delete(c), l.dispose()));
        }
      };
    }
  };
  return c;
}
function U_(i) {
  const n = window, l = n[e0] ?? (n[e0] = { runtimes: /* @__PURE__ */ new Set(), warnings: /* @__PURE__ */ new Set() }), s = i.autoUpdate ?? !0, c = (d) => d.protocol === fh && d.autoUpdate === s && d.scrollGetter === i.scrollGetter && d.scrollListener === i.scrollListener;
  let f = i.shared === !1 ? void 0 : [...l.runtimes].find(c);
  if (!f) {
    if (C_() && i.shared !== !1 && l.runtimes.size) {
      const d = [...l.runtimes].map((w) => w.version).join(", "), m = [...l.runtimes].some((w) => w.protocol !== fh) ? "incompatible runtime protocols" : "different scroll sources or autoUpdate settings", v = `${ch}:${d}:${m}`;
      l.warnings.has(v) || (l.warnings.add(v), console.warn(
        `[Metri] Separate engines (${ch}; existing: ${d}): ${m}. Align versions/configuration to share, or use shared: false for intentional isolation.`
      ));
    }
    f = D_(i, l), i.shared !== !1 && l.runtimes.add(f);
  }
  return f.acquire();
}
var Sb = class extends bb {
  constructor(i = {}) {
    super(), this._disposers = /* @__PURE__ */ new Set(), this._targets = /* @__PURE__ */ new Map(), this._observations = /* @__PURE__ */ new Map(), this._detachEvents = [], this._pendingInitializations = /* @__PURE__ */ new Set(), this._options = { ...i };
  }
  _getEngine() {
    if (!this._runtime) {
      const i = U_(this._options);
      this._runtime = i;
      const n = () => this._runtime === i;
      this._detachEvents = [
        i.engine.on(Lt.OBSERVE, ({ entry: l, owners: s }) => {
          n() && s.has(this) && this.emit(Lt.OBSERVE, { target: l.target, visible: l.isIntersecting, entry: l, metri: this });
        }),
        i.engine.on(Lt.SCROLL, (l) => {
          n() && this.emit(Lt.SCROLL, l);
        }),
        i.engine.on(Lt.VIEWPORT_RESIZE, (l) => {
          n() && this.emit(Lt.VIEWPORT_RESIZE, l);
        }),
        i.engine.on(Lt.REFRESH, ({ target: l, rect: s, owners: c }) => {
          n() && (l === window || this._targets.has(l) || c.has(this)) && this.emit(Lt.REFRESH, { target: l, rect: s, metri: this });
        })
      ];
    }
    return this._runtime.engine;
  }
  _retain(i) {
    const n = this._targets;
    return n.set(i, (n.get(i) ?? 0) + 1), () => {
      const l = n.get(i) ?? 0;
      l > 1 ? n.set(i, l - 1) : n.delete(i);
    };
  }
  _own(i, n = () => {
  }) {
    const l = i.dispose;
    return i.dispose = () => {
      this._disposers.delete(i.dispose) && (n(), l());
    }, this._disposers.add(i.dispose), i;
  }
  /** Attach the shared engine once; safe to call again after disposal. No browser work during SSR. */
  init() {
    if (ms()) {
      this._getEngine().init();
      for (const i of this._pendingInitializations) i();
    }
  }
  /** Cache-only snapshots. These getters never acquire an engine or read layout. */
  get windowSize() {
    var i;
    return (i = this._runtime) == null ? void 0 : i.engine.windowSize;
  }
  get viewport() {
    var i;
    return (i = this._runtime) == null ? void 0 : i.engine.viewport;
  }
  get scroll() {
    var i;
    return ((i = this._runtime) == null ? void 0 : i.engine.scroll) ?? { scrollX: 0, scrollY: 0 };
  }
  /** Own one bounds subscription. Registration never reads geometry; cached initial delivery is asynchronous. */
  track(i, n, l) {
    const s = this._getEngine(), c = this._retain(i);
    return this._own(s.track(i, n, l), c);
  }
  /** Own one viewport subscription. Safe to register during SSR; measurements start in the browser. */
  trackViewport(i) {
    let n, l = !1;
    const s = () => {
      !n && !l && (n = this._getEngine().trackViewport(i)), this._pendingInitializations.delete(s);
    };
    return ms() ? s() : this._pendingInitializations.add(s), this._own({
      get viewport() {
        return n == null ? void 0 : n.viewport;
      },
      refresh: () => l ? Promise.reject(new DOMException("Measurement canceled", "AbortError")) : ms() ? (s(), n.refresh()) : Promise.reject(new Error("Viewport measurements require a browser")),
      dispose: () => {
        l = !0, this._pendingInitializations.delete(s), n == null || n.dispose();
      }
    });
  }
  measure(i, n) {
    return Array.isArray(i) ? Promise.all(i.map((l) => this.measure(l, n))) : this._getEngine().measure(i, n, this);
  }
  measureSync(i, n) {
    return Array.isArray(i) ? this._getEngine().measureSync(i, n) : this._getEngine().measureSync(i, n);
  }
  /** Flush the shared queue. All clients' reads finish before their callbacks run. */
  update() {
    var i;
    (i = this._runtime) == null || i.engine.update();
  }
  /**
   * Track scroll progress using shared bounds and a CSS viewport height (lvh by default).
   * Registration seeds current from ready caches without reading layout or invoking onProgress.
   * Updates wait for both measurements, then run on scroll and changes to bounds or the selected height.
   * Scroll updates only read the cache. Dispose the handle to release its ownership.
   */
  progress(i, n = {}) {
    const { mode: l = "lvh", onProgress: s } = n;
    let c = 0, f = !1, d, m, v;
    const w = (D = !1, j = !0) => {
      var de;
      if (f) return;
      const G = b.bounds, X = (de = this.viewport) == null ? void 0 : de[l], { scrollY: P } = this.scroll;
      !G || X === void 0 || X + G.height <= 0 || (c = Math.max(0, Math.min(1, (X - (G.y - P)) / (X + G.height))), j && (!D && G === d && X === m && P === v || (d = G, m = X, v = P, s == null || s(c))));
    }, b = this.track(i, () => w());
    w(!1, !1);
    const y = this.on(Lt.SCROLL, () => w(!0)), x = this.on(Lt.VIEWPORT_RESIZE, () => w()), O = () => {
      f || (f = !0, y(), x(), b.dispose(), this._disposers.delete(O));
    };
    return this._disposers.add(O), {
      get current() {
        return c;
      },
      dispose: O
    };
  }
  /** Visibility registration owned by this client, even when the native observer is pooled. */
  observe(i, n = {}, l) {
    const s = this._getEngine(), c = s.observe(
      i,
      n,
      this,
      l && ((d) => {
        l({ target: d.target, visible: d.isIntersecting, entry: d, metri: this });
      })
    ), f = this._own({ dispose: c }, () => {
      this._observations.delete(f);
    });
    return this._observations.set(f, { element: i, key: s.getConfigKey(n) }), f;
  }
  /** Release only this client's observations of the element. */
  unobserve(i) {
    for (const [n, { element: l }] of this._observations)
      l === i && n.dispose();
  }
  /** Release only this client's observations with this configuration. */
  disposeIntersectionObserver(i) {
    if (!this._runtime) return;
    const n = this._runtime.engine.getConfigKey(i);
    for (const [l, s] of this._observations)
      s.key === n && l.dispose();
  }
  attachScrollListener() {
    this._getEngine().attachScrollListener();
  }
  /** Changing a live source requires exclusive ownership; never silently reconfigure other clients. */
  setScrollHandlers(i, n) {
    this._getEngine(), this._runtime.setScrollHandlers(i, n), this._options = { ...this._options, scrollGetter: i, scrollListener: n };
  }
  /** Release this client's resources. Event callbacks survive reinitialization; unsubscribe them separately. */
  dispose() {
    const i = this._runtime;
    this._runtime = void 0;
    for (const n of this._detachEvents) n();
    this._detachEvents = [];
    for (const n of [...this._disposers]) n();
    i == null || i.engine.cancelRequests(this), this._targets = /* @__PURE__ */ new Map(), i == null || i.release();
  }
};
function dh(i) {
  const n = wb(i);
  return { fixed: n, sticky: n ? null : j_(i) };
}
var $_ = 0, L_ = class extends vb {
  constructor({ id: i, element: n, source: l, dc: s, metri: c, validateElement: f }) {
    if (super(), this._rect = null, this._state = { el: null, active: !1, stickyKind: !1, pinned: !1 }, this._destroyed = !1, this.tracking = null, this.offObserve = null, this.offGeometry = null, this.offDestroy = null, this.offFrame = null, this.scrollAttached = !1, this.sticky = null, this.fixed = !1, this.stickyOffset = { left: 0, top: 0 }, this.measure = () => {
      var d;
      (d = this.tracking) == null || d.refresh().catch((m) => {
        if (m.name !== "AbortError") throw m;
      });
    }, this.handleGeometry = () => {
      const d = this.el;
      if (!d) return;
      const { fixed: m, sticky: v } = dh(d);
      m !== this.fixed || v !== this.sticky ? this.refresh() : this.measure();
    }, this.recompute = (d = this.metri.scroll.scrollY) => {
      var w;
      this.lastScroll = d;
      const m = (w = this.tracking) == null ? void 0 : w.bounds, v = this.fixed ? this.metri.scroll : { scrollX: 0, scrollY: d };
      this.setRect(
        m ? {
          left: m.left - v.scrollX,
          top: m.top - v.scrollY,
          width: m.width,
          height: m.height
        } : null
      );
    }, this.handleRefresh = () => {
      if (this.recompute(), this.sticky && this._rect) {
        const d = this.sticky.getBoundingClientRect();
        this.stickyOffset = { left: this._rect.left - d.left, top: this._rect.top - d.top };
      }
    }, this.updateStickyBounds = (d) => {
      this._rect && this.setRect({
        left: d.left + this.stickyOffset.left,
        top: d.top + this.stickyOffset.top,
        width: this._rect.width,
        height: this._rect.height
      });
    }, this.handleScroll = () => {
      this.recompute();
    }, this.id = i ?? `heim-${++$_}`, !l && !s) throw new Error("Provide a tracking source.");
    this.source = l ?? s, this.ownsMetri = !c, this.metri = c ?? new Sb(), this.validateElement = f, this.offDestroy = this.source.on("destroy", () => this.destroy());
    try {
      this.assertAlive(), this.ownsMetri && this.metri.init(), n && this.setElement(n);
    } catch (d) {
      throw this.destroy(), d;
    }
  }
  get rect() {
    return this._rect;
  }
  get el() {
    return this._state.el;
  }
  get state() {
    return this._state;
  }
  get destroyed() {
    return this._destroyed;
  }
  /** Bind/rebind a placeholder; null detaches without destroying this tracker. */
  setElement(i) {
    var n;
    this.assertAlive(), i !== this.el && (i && ((n = this.validateElement) == null || n.call(this, i)), this.detach(), this.setState({ el: i, active: !1, stickyKind: !1, pinned: !1 }), i && (this.tracking = this.metri.track(i, this.handleRefresh), this.offGeometry = this.source.on("geometry", this.handleGeometry), this.offFrame = this.source.on("frame", (l) => {
      !this.sticky && !this.fixed && l !== this.lastScroll && this.recompute(l);
    }), this.refresh()));
  }
  /** Rediscover sticky ancestry and queue bounds for Metri's next measurement batch. */
  refresh() {
    var l;
    this.assertAlive();
    const i = this.el;
    if (!i) return;
    (l = this.offObserve) == null || l.call(this), this.offObserve = null;
    const n = dh(i);
    this.fixed = n.fixed, this.sticky = n.sticky, this.setState({ el: i, active: !1, pinned: !1, stickyKind: !!this.sticky }), this.setScrollAttached(!this.sticky && !this.fixed), this.measure(), this.offObserve = this.source.observe(
      this.id,
      i,
      (s) => {
        const c = this._state.stickyKind && s;
        this.setState({ ...this._state, active: s, pinned: c }), this.sticky || this.measure();
      },
      this.updateStickyBounds
    );
  }
  /** Terminal and idempotent. Releases owned measurements; a supplied Metri client remains caller-owned. */
  destroy() {
    var i;
    this._destroyed || (this.detach(), (i = this.offDestroy) == null || i.call(this), this.offDestroy = null, this._destroyed = !0, this.setState({ el: null, active: !1, stickyKind: !1, pinned: !1 }), this.ownsMetri && this.metri.dispose(), this.off("update"), this.off("bounds"));
  }
  assertAlive() {
    if (this._destroyed || this.source.destroyed)
      throw new Error("TrackedElement or its tracking source has been destroyed.");
  }
  setState(i) {
    this._state = i, this.emit("update", this);
  }
  setRect(i) {
    const n = this._rect;
    n === i || n && i && n.left === i.left && n.top === i.top && n.width === i.width && n.height === i.height || (this._rect = i, this.emit("bounds", i));
  }
  setScrollAttached(i) {
    this.scrollAttached !== i && (this.scrollAttached = i, i ? this.metri.on("scroll", this.handleScroll) : this.metri.off("scroll", this.handleScroll));
  }
  detach() {
    var i, n, l, s;
    (i = this.offObserve) == null || i.call(this), this.offObserve = null, (n = this.offGeometry) == null || n.call(this), this.offGeometry = null, (l = this.offFrame) == null || l.call(this), this.offFrame = null, this.setScrollAttached(!1), (s = this.tracking) == null || s.dispose(), this.tracking = null, this.sticky = null, this.fixed = !1, this.lastScroll = void 0, this.setRect(null);
  }
}, k_ = class {
  constructor() {
    this.lastMovement = -1 / 0, this.velocity = 0, this.frameMs = 1e3 / 60;
  }
  sample(i, n, l) {
    const s = this.previousTime === void 0 ? 0 : n - this.previousTime, c = this.previousY === void 0 ? 0 : i - this.previousY;
    if (this.previousY = i, this.previousTime = n, s <= 0 || s > 100)
      return this.velocity = 0, 0;
    if (s <= 40 && (this.frameMs += (s - this.frameMs) * 0.25), c !== 0) {
      const f = c / s;
      this.velocity = Math.sign(f) === Math.sign(this.velocity) ? (this.velocity + f) / 2 : f, this.lastMovement = n;
    } else n - this.lastMovement >= Math.min(2 * this.frameMs, 32) && (this.velocity = 0);
    return this.velocity * Math.min(this.frameMs * l, 32);
  }
};
function G_(i, n) {
  let l = parseFloat(getComputedStyle(i).top), s, c, f, d = !1;
  const m = (v = n.scrollGetter(), w = !1) => {
    var D, j, G, X;
    (w || v !== s) && (s = v, f = i.getBoundingClientRect(), (D = n.onBounds) == null || D.call(n, f));
    const b = Math.abs(f.top - l) < 1, y = ((j = n.prediction) == null ? void 0 : j.call(n)) ?? 0, x = f.top - l, O = Math.min(Math.abs(y), 128) + (d ? 2 : 0);
    if (d = !1, !b && x * y > 0 && Math.abs(x) <= O && i.parentElement) {
      const P = i.parentElement.getBoundingClientRect();
      d = P.top - y <= l && P.bottom - y >= l + f.height;
    }
    (G = n.onRequest) == null || G.call(n, b, d), b !== c && (c = b, (X = n.onChange) == null || X.call(n, b));
  };
  return {
    update: m,
    refresh: () => {
      l = parseFloat(getComputedStyle(i).top), m(n.scrollGetter(), !0);
    }
  };
}
var V_ = (i) => {
  if (i === window)
    return { width: window.innerWidth, height: window.innerHeight };
  const n = i.getBoundingClientRect();
  return { width: n.width, height: n.height };
}, B_ = (i, n) => {
  if (i !== window) {
    const l = new ResizeObserver(n);
    return l.observe(i), () => l.disconnect();
  }
  return window.addEventListener("resize", n), () => window.removeEventListener("resize", n);
}, q_ = (i) => (window.addEventListener("scroll", i, { passive: !0 }), () => window.removeEventListener("scroll", i)), H_ = ["position", "top", "left", "transform", "height"];
function j_(i) {
  let n = i;
  for (; n && n !== document.body; ) {
    if (getComputedStyle(n).position === "sticky") return n;
    n = n.parentElement;
  }
  return null;
}
var Y_ = class extends vb {
  constructor(i = {}) {
    if (super(), this._projector = null, this.requests = /* @__PURE__ */ new Map(), this.paddingRequests = /* @__PURE__ */ new Map(), this.observers = /* @__PURE__ */ new Map(), this.stickyResizeListeners = /* @__PURE__ */ new Set(), this.stickyFrameListeners = /* @__PURE__ */ new Set(), this.scrollPrediction = new k_(), this.anticipatedSticky = /* @__PURE__ */ new Set(), this.predictedScrollDelta = 0, this._canvas = null, this.offViewportListener = null, this._destroyed = !1, this.savedStyles = [], this.refresh = () => {
      if (this._destroyed) return;
      const { width: l, height: s } = this.viewportGetter(this._viewportElement), c = s * this.padding, f = s + 2 * c, d = this._geometry, m = !d || d.viewport.width !== l || d.viewport.height !== s || d.canvas.height !== f;
      m && (this._geometry = {
        viewport: { left: 0, top: 0, width: l, height: s },
        canvas: { left: 0, top: -c, width: l, height: f },
        clip: { left: 0, top: c, width: l, height: s }
      });
      for (const v of this.stickyResizeListeners) v();
      m && (this.applyHeight(), this.applyPosition(), this.emit("geometry", this._geometry), this.emit("update", this));
    }, typeof window > "u")
      throw new Error("Construct DynamicCanvas in a browser after the DOM mounts.");
    this._viewportElement = i.viewportElement ?? window, this.scrollGetter = i.scrollGetter ?? (() => window.scrollY), this.scrollListener = i.scrollListener ?? q_, this.viewportGetter = i.viewportGetter ?? V_, this.viewportListener = i.viewportListener ?? B_;
    const n = i.defaultMode ?? "absolute";
    this._mode = n, this._defaultMode = n, this._padding = i.padding ?? 0.25, this.validatePadding(this._padding), this.resolvedPadding = this._padding, this._predictSticky = i.predictSticky ?? 1, this.validatePredictSticky(this._predictSticky), this.ownsMetri = !i.metri, this.metri = i.metri ?? new Sb();
    try {
      this.ownsMetri && this.metri.init(), this.subscribeViewport(), this.refresh(), i.canvas && this.bindCanvas(i.canvas);
    } catch (l) {
      throw this.destroy(), l;
    }
  }
  subscribeViewport() {
    this.offViewportListener && (this.offViewportListener(), this.offViewportListener = null), this.offViewportListener = this.viewportListener(this._viewportElement, this.refresh);
  }
  get geometry() {
    return this._geometry;
  }
  get destroyed() {
    return this._destroyed;
  }
  get projector() {
    return this._projector;
  }
  get predictSticky() {
    return this._predictSticky;
  }
  /** True while any unpinned observer is requesting fixed mode in anticipation. */
  get anticipatingSticky() {
    return this.anticipatedSticky.size > 0;
  }
  setPredictSticky(i) {
    this.assertAlive(), this.validatePredictSticky(i), this._predictSticky = i, this.predictedScrollDelta = 0;
    for (const n of this.stickyFrameListeners) n(this.scrollGetter());
    this.emit("update", this);
  }
  validatePredictSticky(i) {
    if (i !== !1 && (!Number.isFinite(i) || i < 0))
      throw new RangeError("Sticky prediction must be false or a finite non-negative number of frames.");
  }
  /** Own one adapter. Replacing or clearing it destroys its existing bindings. */
  setProjector(i) {
    if (this.assertAlive(), i != null && i.destroyed) throw new Error("Cannot attach a destroyed projector.");
    if (this._projector === i) return this;
    i == null || i.attach(this);
    const n = this._projector;
    return this._projector = i, n == null || n.destroy(), this;
  }
  /** Create a DOM tracker and delegate binding to the configured renderer adapter. */
  track(i, ...n) {
    this.assertAlive();
    const l = this._projector;
    if (!l || l.destroyed) throw new Error("Set a live projector before tracking objects.");
    const s = new L_({ dc: this, metri: this.metri, element: i });
    try {
      return l.bind(s, n[0], n[1]);
    } catch (c) {
      throw s.destroy(), c;
    }
  }
  /** Call before rendering in the application's existing loop. */
  update(i = performance.now()) {
    var n;
    this._destroyed || (this.metri.update(), this.tickScrollOffset(i), (n = this._projector) == null || n.update());
  }
  assertAlive() {
    if (this._destroyed) throw new Error("DynamicCanvas has been destroyed.");
  }
  validatePadding(i) {
    if (!Number.isFinite(i) || i < 0)
      throw new RangeError("Canvas padding must be finite and non-negative.");
  }
  /** Current canvas element, or null if none has been bound yet. */
  get canvas() {
    return this._canvas;
  }
  /** Currently resolved mode. */
  get mode() {
    return this._mode;
  }
  /** Fallback mode used when no requests are active. */
  get defaultMode() {
    return this._defaultMode;
  }
  /** Overscan ratio per edge: canvas height = viewport height * (1 + 2 * padding). */
  get padding() {
    return this.resolvedPadding;
  }
  /**
   * Element currently treated as "the viewport." Defaults to `window`;
   * override with `setViewportElement`. Exposed primarily as an identifier for
   * downstream consumers (e.g. `TrackedElement` filters metri's `'refresh'`
   * events on this).
   */
  get viewportElement() {
    return this._viewportElement;
  }
  /**
   * Override the fullscreen measurement ruler. Pass null to revert to window.
   * This changes the bounds source, not the scroll root or viewport origin.
   */
  setViewportElement(i) {
    this.assertAlive();
    const n = i ?? window;
    this._viewportElement !== n && (this._viewportElement = n, this.subscribeViewport(), this.refresh(), this.emit("update", this));
  }
  getViewportHeight() {
    return this._geometry.viewport.height;
  }
  /**
   * Bind (or unbind) the canvas DOM element. Pass null on unmount. Idempotent
   * for the same element. The class applies its current mode/padding to the
   * canvas as soon as one is bound.
   */
  bindCanvas(i) {
    if (this.assertAlive(), this._canvas !== i) {
      if (this._canvas)
        for (const { key: n, value: l, priority: s } of this.savedStyles)
          this._canvas.style.setProperty(n, l, s);
      this._canvas = i, this.savedStyles = i ? H_.map((n) => ({
        key: n,
        value: i.style.getPropertyValue(n),
        priority: i.style.getPropertyPriority(n)
      })) : [], i && (this.applyHeight(), this.applyPosition()), this.emit("update", this);
    }
  }
  /**
   * Multi-source mode arbitration. Use a string id or an owner object; pass
   * `null` to clear its request.
   * Priority: any `'fixed'` request → fixed; else any `'absolute'` request →
   * absolute; else `defaultMode`. Both override directions exist so a `fixed`
   * default can be flipped to absolute by an observer, and vice versa.
   */
  requestMode(i, n) {
    this.assertAlive(), n === null ? this.requests.delete(i) : this.requests.set(i, n), this.applyResolvedMode();
  }
  /** Set the fallback mode used when no requests are active. */
  setDefaultMode(i) {
    if (this.assertAlive(), this._defaultMode === i) return;
    this._defaultMode = i;
    const n = this._mode;
    this.applyResolvedMode(), this._mode === n && this.emit("update", this);
  }
  setPadding(i) {
    this.assertAlive(), this.validatePadding(i), this._padding !== i && (this._padding = i, this.applyResolvedPadding());
  }
  /** Require at least this overscan for an owner; null releases its request. */
  requestPadding(i, n) {
    this.assertAlive(), n === null ? this.paddingRequests.delete(i) : (this.validatePadding(n), this.paddingRequests.set(i, n)), this.applyResolvedPadding();
  }
  applyResolvedPadding() {
    let i = this._padding;
    for (const n of this.paddingRequests.values()) i = Math.max(i, n);
    i !== this.resolvedPadding && (this.resolvedPadding = i, this.refresh(), this.emit("update", this));
  }
  /**
   * Observe an element. The class picks the canvas mode and the detection
   * mechanism from the element itself:
   *
   *  - Has a `position: sticky` ancestor (and is not itself fixed) → request `'fixed'` while pinned,
   *    or shortly before entry when predictSticky is enabled; otherwise request
   *    `'absolute'` while the observed element intersects the viewport.
   *  - Is laid out against the viewport through `position: fixed` → request
   *    `'fixed'` while intersecting the viewport, so the canvas never trails it.
   *  - Otherwise → request `'absolute'` while intersecting the viewport.
   *
   * `onChange` fires only on transitions of the active state. `onStickyBounds`
   * shares the sticky ancestor's measured viewport bounds, including unpinned
   * movement when a scroll jump skips its entire pinned interval.
   *
   * Returns an unobserve function. Calling it clears the request and
   * detaches the underlying DOM observer. Calling `observe` again with the
   * same `id` cleanly replaces the previous binding.
   */
  observe(i, n, l, s) {
    this.assertAlive();
    const c = this.observers.get(i);
    c && c();
    const { fixed: f, sticky: d } = dh(n);
    let m = !1, v = !1;
    const w = () => this.requestMode(i, v || f && m ? "fixed" : m ? "absolute" : null), b = this.observeVisibility(n, (O) => {
      m = O, w(), d || l == null || l(O);
    }), y = d ? this.observeSticky(
      i,
      d,
      (O) => {
        v = O, w();
      },
      l,
      s
    ) : null, x = () => {
      b(), y == null || y(), this.requestMode(i, null);
    };
    return this.observers.set(i, x), () => {
      this.observers.get(i) === x && (x(), this.observers.delete(i));
    };
  }
  /** Terminal, idempotent cleanup. Restores owned styles; never removes the caller's canvas. */
  destroy() {
    if (!this._destroyed) {
      this.setProjector(null);
      for (const i of this.observers.values()) i();
      this.observers.clear(), this.requests.clear(), this.paddingRequests.clear(), this.stickyResizeListeners.clear(), this.stickyFrameListeners.clear(), this.anticipatedSticky.clear(), this.offViewportListener && (this.offViewportListener(), this.offViewportListener = null), this.bindCanvas(null), this._destroyed = !0, this.emit("destroy", this), this.ownsMetri && this.metri.dispose(), this.off("mode"), this.off("geometry"), this.off("update"), this.off("destroy"), this.off("frame");
    }
  }
  observeSticky(i, n, l, s, c) {
    const f = this.scrollListener;
    let d = !1;
    const m = G_(n, {
      scrollGetter: this.scrollGetter,
      prediction: () => this.predictedScrollDelta,
      onBounds: c,
      onChange: s,
      onRequest: (y, x) => {
        const O = this.anticipatedSticky.has(i);
        x ? this.anticipatedSticky.add(i) : this.anticipatedSticky.delete(i), d !== (y || x) && (d = y || x, l(d)), O !== x && this.emit("update", this);
      }
    }), v = m.update;
    v();
    const w = f(() => v());
    this.stickyFrameListeners.add(v);
    const b = m.refresh;
    return this.stickyResizeListeners.add(b), () => {
      w(), this.stickyFrameListeners.delete(v), this.stickyResizeListeners.delete(b), this.anticipatedSticky.delete(i) && this.emit("update", this);
    };
  }
  observeVisibility(i, n) {
    let l = null;
    const s = new IntersectionObserver(
      (c) => {
        const f = c[c.length - 1];
        if (!f) return;
        const d = f.isIntersecting;
        d !== l && (l = d, n(d));
      },
      { threshold: 0 }
    );
    return s.observe(i), () => s.disconnect();
  }
  /**
   * Prepare tracking and commit canvas positioning together before projection.
   * Sticky bounds are sampled only when scroll changes (or on explicit refresh).
   * Call even in fixed mode so unpinning is resolved in this same frame.
   */
  tickScrollOffset(i = performance.now()) {
    if (this._destroyed) return;
    const n = this.scrollGetter();
    this.predictedScrollDelta = this.scrollPrediction.sample(n, i, this._predictSticky || 0);
    for (const c of this.stickyFrameListeners) c(n);
    this.emit("frame", n);
    const l = this._canvas;
    if (!l) return;
    if (l.style.position !== this._mode) {
      this.applyPosition(n);
      return;
    }
    if (this._mode !== "absolute") return;
    const s = n - this.getViewportHeight() * this.padding;
    l.style.transform = `translate3d(0px, ${s}px, 0px)`;
  }
  applyResolvedMode() {
    let i = !1, n = !1;
    for (const s of this.requests.values())
      s === "fixed" ? i = !0 : s === "absolute" && (n = !0);
    const l = i ? "fixed" : n ? "absolute" : this._defaultMode;
    this._mode !== l && (this._mode = l, this.emit("mode", l), this.emit("update", this));
  }
  applyHeight() {
    const i = this._canvas;
    i && (i.style.height = `${this._geometry.canvas.height}px`);
  }
  applyPosition(i = this.scrollGetter()) {
    const n = this._canvas;
    if (n)
      if (this._mode === "fixed")
        n.style.position = "fixed", n.style.top = `${this._geometry.canvas.top}px`, n.style.left = "0", n.style.transform = "none";
      else {
        const l = i - this.getViewportHeight() * this.padding;
        n.style.position = "absolute", n.style.top = "0", n.style.left = "0", n.style.transform = `translate3d(0px, ${l}px, 0px)`;
      }
  }
};
let Kh = class extends Error {
  constructor(l) {
    super(l.message, { cause: l.cause });
    q(this, "code");
    q(this, "severity");
    q(this, "fix");
    q(this, "where");
    q(this, "cause");
    q(this, "detail");
    this.name = "VGPUError", this.code = l.code, this.severity = l.severity ?? "error", this.fix = l.fix, this.where = l.where, this.cause = l.cause, this.detail = l.detail;
  }
};
class Kt extends Kh {
  constructor(n) {
    super({ ...n, severity: "error" }), this.name = "ValidationError";
  }
}
function F_(i) {
  return new Kh({
    code: "VGPU-FEATURE-UNSUPPORTED",
    message: `Adapter does not support requested feature(s): ${i.map((n) => `"${n}"`).join(", ")}.`,
    fix: "Remove the unsupported name(s) from init({ requiredFeatures: [...] }) or run on an adapter that supports them; gate optional code paths on device.features after init.",
    where: "init"
  });
}
function X_(i, n) {
  if (!i)
    return;
  const l = (n ?? []).filter((s) => !i.has(s));
  if (l.length)
    throw F_(l);
}
const I_ = {
  map_read: 1,
  map_write: 2,
  copy_src: 4,
  copy_dst: 8,
  index: 16,
  vertex: 32,
  uniform: 64,
  storage: 128,
  indirect: 256,
  query_resolve: 512
};
function Cs(i) {
  const n = globalThis.GPUBufferUsage;
  return i.reduce((l, s) => l | K_(s, n), 0);
}
function K_(i, n) {
  const l = i.toUpperCase();
  return (n == null ? void 0 : n[l]) ?? I_[i];
}
function t0() {
  var i;
  return ((i = globalThis.GPUMapMode) == null ? void 0 : i.READ) ?? 1;
}
const Q_ = {
  copy_src: 1,
  copy_dst: 2,
  texture_binding: 4,
  storage_binding: 8,
  render_attachment: 16
};
function _b(i) {
  const n = globalThis.GPUTextureUsage;
  return i.reduce((l, s) => l | Z_(s, n), 0);
}
function Z_(i, n) {
  const l = i.toUpperCase();
  return (n == null ? void 0 : n[l]) ?? Q_[i];
}
function xb(i) {
  return "__vgpuMockBytes" in i;
}
function Eb(i) {
  return "__vgpuMockBytes" in i;
}
let P_ = 1;
function Xo(i) {
  return Object.freeze({ kind: i, id: P_++ });
}
class Io {
  constructor() {
    q(this, "callbacks", /* @__PURE__ */ new Set());
    q(this, "destroyed", !1);
  }
  onDestroy(n, l) {
    return this.destroyed ? (l(n), () => {
    }) : (this.callbacks.add(l), () => {
      this.callbacks.delete(l);
    });
  }
  emit(n) {
    if (this.destroyed)
      return !1;
    this.destroyed = !0;
    const l = [...this.callbacks];
    this.callbacks.clear();
    const s = [];
    for (const c of l)
      try {
        c(n);
      } catch (f) {
        s.push(f);
      }
    if (s.length)
      throw s[0];
    return !0;
  }
}
var ja, us;
class ai {
  constructor(n, l, s, c = "owned") {
    ne(this, ja);
    q(this, "device");
    q(this, "gpu");
    q(this, "options");
    q(this, "ownership");
    q(this, "destroySignal", new Io());
    q(this, "identity", Xo("buffer"));
    q(this, "destroyed", !1);
    this.device = n, this.gpu = l, this.options = s, this.ownership = c, Object.defineProperty(this, "assertUsable", { value: (f, d) => Y(this, ja, us).call(this, f, d) });
  }
  get resourceIdentity() {
    return this.identity;
  }
  onDestroy(n) {
    return this.destroySignal.onDestroy(this, n);
  }
  write(n, l = 0) {
    Y(this, ja, us).call(this, "Buffer.write"), this.ownership === "external" && this.validateExternalOperation("write", l, n.byteLength, "copy_dst");
    try {
      this.device.queue.writeBuffer(this.gpu, l, n);
    } catch (s) {
      throw this.ownership !== "external" ? s : go("Buffer.write", "The external GPUBuffer rejected the write operation.", s);
    }
  }
  async read(n, l = 0) {
    Y(this, ja, us).call(this, "Buffer.read"), this.ownership === "external" && this.validateExternalOperation("read", l, n, "copy_src");
    try {
      const s = await this.device.readback.read(this.gpu, n, l);
      return Y(this, ja, us).call(this, "Buffer.read"), s;
    } catch (s) {
      throw s instanceof Kt || this.ownership !== "external" ? s : go("Buffer.read", "The external GPUBuffer rejected the read operation.", s);
    }
  }
  destroy() {
    this.destroyed || (this.destroyed = !0, this.destroySignal.emit(this), this.ownership === "owned" && !xb(this.gpu) && this.gpu.destroy());
  }
  dispose() {
    this.destroy();
  }
  validateExternalOperation(n, l, s, c) {
    if (!(Number.isSafeInteger(l) && l >= 0 && l % 4 === 0 && Number.isSafeInteger(s) && s >= 0 && s % 4 === 0 && l <= this.options.size && s <= this.options.size - l))
      throw go(`Buffer.${n}`, "External buffer offsets and lengths must be non-negative, 4-byte aligned, and within the buffer size.");
    if ((this.gpu.usage & Cs([c])) === 0)
      throw go(`Buffer.${n}`, `External buffer is missing ${c.toUpperCase()} usage.`);
  }
}
ja = new WeakSet(), us = function(n = "Buffer", l) {
  if (l && l.gpu !== this.device.gpu)
    throw new Kt({ code: "VGPU-BUFFER-DEVICE-MISMATCH", message: "Buffer belongs to a different GPU device.", where: n });
  if (this.destroyed)
    throw new Kt({
      code: "VGPU-BUFFER-DISPOSED",
      message: "Buffer is destroyed.",
      where: n,
      fix: "Wrap or create a live GPUBuffer before using it."
    });
  this.device.assertUsable(n);
};
function go(i, n, l) {
  return new Kt({
    code: "VGPU-EXTERNAL-BUFFER-VALIDATION",
    message: n,
    where: i,
    cause: l,
    fix: "Use a buffer with the required usage flags and an aligned in-range operation."
  });
}
function J_(i) {
  if (ax(i))
    throw rx();
  const n = { version: 1, mappings: [] }, l = {
    version: 1,
    modules: [{ path: "<runtime>", text: i }],
    diagnostics: [],
    sourceMap: n,
    cacheKey: W_(i)
  };
  return {
    kind: "wgsl",
    wgsl: i,
    source: { text: i, path: "<runtime>", imports: [] },
    ast: l,
    sourceMap: n,
    diagnostics: [],
    cacheKey: l.cacheKey,
    entryPoints: ex(i),
    stats: { lines: i.split(/\r?\n/).length, bytes: new TextEncoder().encode(i).byteLength, bindGroups: 0 }
  };
}
function W_(i) {
  let n = 2166136261;
  for (let l = 0; l < i.length; l++)
    n = Math.imul(n ^ i.charCodeAt(l), 16777619);
  return { default: `vgpu-wgsl-1:${(n >>> 0).toString(16).padStart(8, "0")}` };
}
function ex(i) {
  const n = [], l = tx(i);
  for (let s = l(); s !== void 0; s = l()) {
    let c = !1;
    for (; s === "@"; )
      if (/^(vertex|fragment|compute)$/.test(l()) && (c = !0), s = l(), s === "(") {
        if (!nx(l))
          return n;
        s = l();
      }
    if (s === "fn") {
      const f = l();
      s = l(), c && s === "(" && f && To.test(f) && n.push(f);
    }
    ix(l, s);
  }
  return n;
}
const To = new RegExp("[_\\p{XID_Start}]\\p{XIDC}*", "uy");
function tx(i) {
  let n = 0;
  return () => {
    for (; n < i.length; ) {
      const l = n;
      if (new RegExp("\\p{Pat_WS}", "u").test(i[l])) {
        n++;
        continue;
      }
      if (i.startsWith("//", l)) {
        for (; n < i.length && !/[\n-\r\u0085\u2028\u2029]/.test(i[n]); )
          n++;
        continue;
      }
      if (i.startsWith("/*", l)) {
        n += 2;
        let c = 1;
        for (; n < i.length && c > 0; )
          i.startsWith("/*", n) ? (c++, n += 2) : i.startsWith("*/", n) ? (c--, n += 2) : n++;
        continue;
      }
      To.lastIndex = l;
      const s = To.exec(i);
      return s ? (n = To.lastIndex, s[0]) : (n++, i[l]);
    }
  };
}
function nx(i) {
  let n = 1;
  for (let l = i(); l !== void 0; l = i())
    if (l === "(")
      n++;
    else if (l === ")" && --n === 0)
      return !0;
  return !1;
}
function ix(i, n) {
  let l = 0;
  for (let s = n; s !== void 0; s = i())
    if (s === "{")
      l++;
    else {
      if (s === "}" && l > 0 && --l === 0)
        return;
      if (s === ";" && l === 0)
        return;
    }
}
function ax(i) {
  const n = i.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").trimStart();
  return n.startsWith("import ") || n.startsWith("import{");
}
function rx() {
  const i = new Error("Runtime WGSL strings cannot contain import statements. Use a build-time loader or @vgpu/wgsl/runtime.");
  return i.name = "VGPUWGSLRuntimeImportError", i.code = "VGPU-WGSL-RUNTIME-IMPORT", i.severity = "error", i.source = "wgsl", i;
}
function lx(i, n) {
  const l = 2 ** n;
  return [
    Math.max(1, Math.floor(i.width / l)),
    Math.max(1, Math.floor(i.height / l)),
    i.dimension === "3d" ? Math.max(1, Math.floor(i.depthOrArrayLayers / l)) : i.depthOrArrayLayers
  ];
}
function Tb(i, n, l) {
  var m, v;
  const s = (w) => {
    throw new Kt({
      code: "VGPU-CORE-TEXTURE-READ-INVALID",
      where: l,
      message: w,
      fix: 'Select an allocated mip and an in-bounds region on a single-sample texture with usage "copy_src".'
    });
  };
  (!n || !Number.isSafeInteger(n.mipLevel) || n.mipLevel < 0 || n.mipLevel >= i.mipLevelCount) && s("mipLevel must select an allocated mip using a nonnegative safe integer."), i.sampleCount !== 1 && s("Texture readback requires sampleCount 1; resolve multisampled textures explicitly before reading."), i.usage & _b(["copy_src"]) || s('Texture readback requires explicit "copy_src" usage.');
  const c = lx(i, n.mipLevel), f = n.region === "all" ? [0, 0, 0] : (m = n.region) == null ? void 0 : m.origin, d = n.region === "all" ? c : (v = n.region) == null ? void 0 : v.size;
  (!Array.isArray(f) || f.length !== 3 || !Array.isArray(d) || d.length !== 3) && s('region must be "all" or contain origin and size triples.');
  for (let w = 0; w < 3; w++) {
    const b = f[w], y = d[w];
    (!Number.isSafeInteger(b) || b < 0 || !Number.isSafeInteger(y) || y <= 0 || b > c[w] || y > c[w] - b) && s(`Read region axis ${w} is outside mip ${n.mipLevel} extent [${c}].`);
  }
  return { mipLevel: n.mipLevel, origin: [...f], size: [...d], extent: c };
}
function zb(i, n, l) {
  const s = Math.min(n ?? 4294967295, 4294967295);
  if (!Number.isSafeInteger(i) || i <= 0 || i > s)
    throw new Kt({
      code: "VGPU-CORE-TEXTURE-READ-INVALID",
      where: l,
      message: `Readback allocation of ${i} bytes exceeds the supported limit (${s}).`,
      fix: "Read a smaller region or a higher mip level."
    });
}
const n0 = Cs(["copy_dst", "map_read"]);
class sx {
  constructor(n) {
    q(this, "device");
    this.device = n;
  }
  async read(n, l, s) {
    if (xb(n))
      return n.__vgpuMockBytes.slice(s, s + l).buffer;
    const c = this.device.createBuffer({
      size: l,
      usage: n0
    });
    try {
      const f = this.device.createCommandEncoder();
      f.copyBufferToBuffer(n, s, c, 0, l), this.device.queue.submit([f.finish()]), await c.mapAsync(t0());
      const d = c.getMappedRange().slice(0);
      return i0(c), d;
    } finally {
      a0(c);
    }
  }
  async readTexture(n, l) {
    var O, D;
    const s = Qh(n.format, "Readback.readTexture"), c = Tb(n, l, "Readback.readTexture"), [f, d, m] = c.size, v = s.bytesPerPixel, w = ux(f * v, 256), b = w * d * m;
    if (zb(b, (O = this.device.limits) == null ? void 0 : O.maxBufferSize, "Readback.readTexture"), Eb(n)) {
      const j = ((D = n.__vgpuMockMips) == null ? void 0 : D[c.mipLevel]) ?? (c.mipLevel === 0 ? n.__vgpuMockBytes : void 0);
      if (!j)
        throw new Error("Mock texture has no storage for the selected mip.");
      return fx(j, c, s);
    }
    const y = this.device.createBuffer({ size: b, usage: n0 });
    let x;
    try {
      const j = this.device.createCommandEncoder();
      j.copyTextureToBuffer({ texture: n, mipLevel: c.mipLevel, origin: c.origin }, { buffer: y, bytesPerRow: w, rowsPerImage: d }, { width: f, height: d, depthOrArrayLayers: m }), this.device.queue.submit([j.finish()]), await y.mapAsync(t0());
      const G = new Uint8Array(y.getMappedRange());
      x = new Uint8Array(f * d * m * v);
      for (let X = 0; X < d * m; X++) {
        const P = X * w, de = X * f * v;
        x.set(G.subarray(P, P + f * v), de);
      }
      i0(y);
    } finally {
      a0(y);
    }
    return s.swizzle === "bgra-to-rgba" && Ab(x), x;
  }
  destroy() {
  }
}
function i0(i) {
  try {
    i.unmap();
  } catch {
  }
}
function a0(i) {
  try {
    i.destroy();
  } catch {
  }
}
function ux(i, n) {
  return Math.ceil(i / n) * n;
}
const r0 = {
  r8unorm: { bytesPerPixel: 1, components: 1, componentType: "unorm8" },
  rg8unorm: { bytesPerPixel: 2, components: 2, componentType: "unorm8" },
  rgba8unorm: { bytesPerPixel: 4, components: 4, componentType: "unorm8" },
  "rgba8unorm-srgb": { bytesPerPixel: 4, components: 4, componentType: "unorm8" },
  bgra8unorm: { bytesPerPixel: 4, components: 4, componentType: "unorm8", swizzle: "bgra-to-rgba" },
  "bgra8unorm-srgb": { bytesPerPixel: 4, components: 4, componentType: "unorm8", swizzle: "bgra-to-rgba" },
  r16float: { bytesPerPixel: 2, components: 1, componentType: "float16" },
  rg16float: { bytesPerPixel: 4, components: 2, componentType: "float16" },
  rgba16float: { bytesPerPixel: 8, components: 4, componentType: "float16" },
  r32float: { bytesPerPixel: 4, components: 1, componentType: "float32" },
  rg32float: { bytesPerPixel: 8, components: 2, componentType: "float32" },
  rgba32float: { bytesPerPixel: 16, components: 4, componentType: "float32" }
};
function Qh(i, n) {
  const l = r0[i];
  if (l)
    return l;
  throw new Kt({
    code: "VGPU-CORE-UNSUPPORTED-FORMAT",
    message: `Texture.read does not support format ${i}. Supported formats: ${Object.keys(r0).join(", ")}.`,
    where: n
  });
}
function ox(i, n, l = "Texture.readFloats") {
  const s = Qh(n, l), c = s.bytesPerPixel / s.components, f = Math.floor(i.byteLength / c), d = new Float32Array(f), m = new DataView(i.buffer, i.byteOffset, i.byteLength);
  for (let v = 0; v < f; v++)
    s.componentType === "unorm8" ? d[v] = m.getUint8(v) / 255 : s.componentType === "float16" ? d[v] = cx(m.getUint16(v * 2, !0)) : d[v] = m.getFloat32(v * 4, !0);
  return d;
}
function cx(i) {
  const n = i & 32768 ? -1 : 1, l = i >> 10 & 31, s = i & 1023;
  return l === 0 ? n * s * 2 ** -24 : l === 31 ? s === 0 ? n * Number.POSITIVE_INFINITY : Number.NaN : n * (s + 1024) * 2 ** (l - 25);
}
function fx(i, n, l) {
  const { size: [s, c, f], origin: [d, m, v], extent: w } = n, b = s * l.bytesPerPixel, y = new Uint8Array(b * c * f);
  for (let x = 0; x < f; x++)
    for (let O = 0; O < c; O++) {
      const D = (((v + x) * w[1] + m + O) * w[0] + d) * l.bytesPerPixel;
      y.set(i.subarray(D, D + b), (x * c + O) * b);
    }
  return l.swizzle === "bgra-to-rgba" && Ab(y), y;
}
function Ab(i) {
  for (let n = 0; n < i.length; n += 4) {
    const l = i[n];
    i[n] = i[n + 2], i[n + 2] = l;
  }
}
function dx(i) {
  return { size: i, usage: Cs(["copy_src", "copy_dst"]) };
}
class hx {
  constructor(n, l = () => {
  }) {
    q(this, "gpu");
    q(this, "guard");
    this.gpu = n, this.guard = l;
  }
  writeBuffer(n, l, s) {
    this.guard("Queue.writeBuffer"), this.gpu.writeBuffer(n, l, s);
  }
  async flush() {
    var n, l;
    this.guard("Queue.flush"), await ((l = (n = this.gpu).onSubmittedWorkDone) == null ? void 0 : l.call(n)), this.guard("Queue.flush");
  }
}
class mx {
  constructor(n, l) {
    q(this, "gpu");
    q(this, "resolved");
    this.gpu = n, this.resolved = l;
  }
  dispose() {
  }
  get kind() {
    return this.resolved.kind;
  }
  get source() {
    return this.resolved.source;
  }
  get code() {
    return this.resolved.wgsl;
  }
  get entryPoints() {
    return this.resolved.entryPoints;
  }
  get stats() {
    return this.resolved.stats;
  }
}
const px = /* @__PURE__ */ new Set(["copy_src", "copy_dst", "texture_binding", "storage_binding", "render_attachment"]), gx = /* @__PURE__ */ new Set([
  "rgba8unorm",
  "rgba8snorm",
  "rgba8uint",
  "rgba8sint",
  "rgba16float",
  "rgba16uint",
  "rgba16sint",
  "rgba32float",
  "rgba32uint",
  "rgba32sint",
  "r32float",
  "r32uint",
  "r32sint",
  "rg32float",
  "rg32uint",
  "rg32sint"
]), yx = /* @__PURE__ */ new Set([
  "r8unorm",
  "r8snorm",
  "r8uint",
  "r8sint",
  "rg8unorm",
  "rg8snorm",
  "rg8uint",
  "rg8sint",
  "r16uint",
  "r16sint",
  "r16float",
  "rg16uint",
  "rg16sint",
  "rg16float",
  "rgb10a2uint",
  "rgb10a2unorm",
  "rg11b10ufloat",
  "r16unorm",
  "r16snorm",
  "rg16unorm",
  "rg16snorm",
  "rgba16unorm",
  "rgba16snorm"
]);
function Mb(i) {
  return Object.freeze({
    ...i,
    size: Object.freeze([...i.size]),
    usage: Object.freeze([...i.usage]),
    ...i.viewFormats === void 0 ? {} : { viewFormats: Object.freeze([...i.viewFormats]) }
  });
}
function Nb(i) {
  return [i.size[0], i.kind === "1d" ? 1 : i.size[1], i.kind === "2d-array" ? i.layers : i.kind === "3d" ? i.size[2] : 1];
}
function vx(i, n) {
  var y, x;
  const l = (O, D, j) => {
    throw new Kt({ code: O, message: D, fix: j, where: "Device.createTexture" });
  };
  (!i || !["1d", "2d", "3d", "2d-array"].includes(i.kind)) && l("VGPU-TEXTURE-KIND-REQUIRED", "Texture kind must be explicit.", 'Pass kind: "1d", "2d", "3d", or "2d-array".'), "dimension" in i && l("VGPU-TEXTURE-KIND-REQUIRED", "Texture dimension has been replaced by kind.", 'Use kind and, for "2d-array", a separate layers count.');
  const s = i.kind === "1d" ? 1 : i.kind === "3d" ? 3 : 2;
  (!Array.isArray(i.size) || i.size.length !== s || !Array.from(i.size).every(Id)) && l("VGPU-TEXTURE-SIZE-REQUIRED", `Texture ${i.kind} needs ${s} positive integer spatial dimensions.`, "Pass size with exactly the spatial dimensions of kind; put array layers in layers."), (i.kind === "2d-array" ? !Id(i.layers) : i.layers !== void 0) && l("VGPU-TEXTURE-LAYERS-INVALID", "Only 2d-array textures take a positive integer layers count.", 'Use kind: "2d-array", size: [width, height], layers: count.'), (!Array.isArray(i.usage) || i.usage.length === 0 || !Array.from(i.usage).every((O) => px.has(O))) && l("VGPU-TEXTURE-USAGE-REQUIRED", "Texture usage must be a nonempty list of known capabilities.", 'Pass explicit usage, such as ["texture_binding", "copy_dst"]. No capabilities are added automatically.'), (typeof i.format != "string" || !i.format) && l("VGPU-TEXTURE-FORMAT-REQUIRED", "Texture format is required.", 'Pass an explicit GPUTextureFormat, such as "rgba16float".');
  const c = i.mipLevelCount ?? 1, f = i.kind === "1d" ? 1 : Math.floor(Math.log2(Math.max(...i.size))) + 1;
  (!Id(c) || c > f) && l("VGPU-TEXTURE-MIPS-INVALID", `mipLevelCount must be between 1 and ${f}.`, "Omit mipLevelCount for the base level, or request a valid allocation count. Contents are not generated automatically.");
  const d = i.sampleCount ?? 1;
  d !== 1 && d !== 4 && l("VGPU-TEXTURE-SAMPLES-INVALID", "sampleCount must be 1 or 4.", "Omit sampleCount for single-sample storage."), d === 4 && (i.kind !== "2d" || c !== 1 || !i.usage.includes("render_attachment") || i.usage.includes("storage_binding")) && l("VGPU-TEXTURE-SAMPLES-INVALID", "MSAA requires a 2d render attachment with one mip and no storage_binding.", "Use a single-sample texture for storage, arrays or volumes; resolve MSAA into a separate texture."), i.kind === "1d" && (i.usage.includes("render_attachment") || /^(depth|stencil|bc|etc2|eac|astc)/.test(i.format)) && l("VGPU-TEXTURE-KIND-INVALID", "1d textures cannot be render attachments or use depth/stencil/compressed formats.", "Use a 2d texture or a plain color format with non-attachment usage.");
  const m = Nb(i), v = i.kind === "1d" ? "maxTextureDimension1D" : i.kind === "3d" ? "maxTextureDimension3D" : "maxTextureDimension2D", w = (y = n.limits) == null ? void 0 : y[v];
  (w !== void 0 && i.size.some((O) => O > w) || i.kind === "2d-array" && ((x = n.limits) == null ? void 0 : x.maxTextureArrayLayers) !== void 0 && m[2] > n.limits.maxTextureArrayLayers) && l("VGPU-TEXTURE-LIMIT", "Texture dimensions or layers exceed enabled device limits.", "Reduce the allocation or request sufficient limits when initializing the device.");
  const b = (O) => {
    var D;
    return ((D = n.features) == null ? void 0 : D.has(O)) ?? !1;
  };
  i.usage.includes("storage_binding") && !gx.has(i.format) && !(i.format === "bgra8unorm" && b("bgra8unorm-storage")) && !(yx.has(i.format) && b("texture-formats-tier1")) && l("VGPU-TEXTURE-STORAGE-FORMAT", `Format ${i.format} does not support storage_binding with the enabled features.`, "Choose a supported storage format, enable the required format feature, or explicitly omit storage_binding from usage."), i.viewFormats !== void 0 && (!Array.isArray(i.viewFormats) || !Array.from(i.viewFormats).every((O) => typeof O == "string" && O.replace(/-srgb$/, "") === i.format.replace(/-srgb$/, ""))) && l("VGPU-TEXTURE-VIEW-FORMAT", "viewFormats must list formats compatible with the texture format.", "Only the same format or its compatible linear/sRGB counterpart is allowed; native device restrictions also apply.");
}
function Id(i) {
  return typeof i == "number" && Number.isSafeInteger(i) && i > 0;
}
const bx = Symbol.for("vgpu/Texture");
var fb;
fb = bx;
class ga {
  constructor(n, l, s, c = "owned") {
    q(this, "device");
    q(this, "ownership");
    q(this, fb, !0);
    q(this, "destroySignal", new Io());
    q(this, "identity", Xo("texture"));
    q(this, "currentGpu");
    q(this, "currentOptions");
    q(this, "defaultView", null);
    q(this, "destroyed", !1);
    this.device = n, this.ownership = c, this.currentGpu = l, this.currentOptions = Mb(s);
  }
  get gpu() {
    return this.currentGpu;
  }
  get options() {
    return this.currentOptions;
  }
  get size() {
    return this.options.size;
  }
  get format() {
    return this.options.format;
  }
  get usage() {
    return this.options.usage;
  }
  get mipLevelCount() {
    return this.options.mipLevelCount ?? 1;
  }
  get sampleCount() {
    return this.options.sampleCount ?? 1;
  }
  get kind() {
    return this.options.kind;
  }
  get layers() {
    return this.options.kind === "2d-array" ? this.options.layers : 1;
  }
  /** Native dimension retained for low-level interop; kind distinguishes arrays. */
  get dimension() {
    return this.options.kind === "2d-array" ? "2d" : this.options.kind;
  }
  get viewFormats() {
    return this.options.viewFormats ?? [];
  }
  get label() {
    return this.options.label;
  }
  get resourceIdentity() {
    return this.identity;
  }
  onDestroy(n) {
    return this.destroySignal.onDestroy(this, n);
  }
  get view() {
    return this.assertAlive(), this.defaultView ?? (this.defaultView = this.createView()), this.defaultView;
  }
  createView(n) {
    return this.assertAlive("Texture.createView"), this.gpu.createView(this.kind === "2d-array" ? { ...n, dimension: (n == null ? void 0 : n.dimension) ?? "2d-array" } : n);
  }
  /**
   * Raw, unpadded texel bytes in this texture's own format (row stride padding removed).
   * Tightly packed X, then Y, then Z across the selected mip region; `bgra*` is swizzled to RGBA.
   * Use `readFloats()` for float formats to get decoded component values.
   */
  async read(n) {
    this.assertAlive("Texture.read");
    const l = await this.device.readback.readTexture(this.gpu, n);
    return this.assertAlive("Texture.read"), l;
  }
  /**
   * Selected texel components decoded to f32, tightly packed in X/Y/Z order.
   * `float16`/`float32` formats keep their HDR values (no clamping); `unorm8` formats are
   * normalized to `[0, 1]` without srgb gamma conversion.
   */
  async readFloats(n) {
    var c;
    this.assertAlive("Texture.readFloats");
    const l = Qh(this.options.format, "Texture.readFloats"), { size: s } = Tb(this.gpu, n, "Texture.readFloats");
    return zb(s[0] * s[1] * s[2] * l.components * 4, (c = this.device.gpu.limits) == null ? void 0 : c.maxBufferSize, "Texture.readFloats"), ox(await this.read(n), this.options.format);
  }
  destroy() {
    if (!this.destroyed) {
      this.destroyed = !0, this.defaultView = null;
      try {
        this.destroySignal.emit(this);
      } finally {
        this.ownership !== "external" && !Eb(this.gpu) && this.gpu.destroy();
      }
    }
  }
  dispose() {
    this.destroy();
  }
  assertAlive(n = "Texture") {
    var l, s;
    if (this.destroyed)
      throw new Kt({ code: "VGPU-CORE-TEXTURE-DESTROYED", message: "Texture is destroyed", where: n });
    (s = (l = this.device).assertUsable) == null || s.call(l, n);
  }
}
function wx(i) {
  const [n, l, s] = Nb(i), c = {
    label: i.label,
    size: { width: n, height: l, depthOrArrayLayers: s },
    dimension: i.kind === "2d-array" ? "2d" : i.kind,
    format: i.format,
    usage: _b(i.usage)
  };
  return i.mipLevelCount !== void 0 && (c.mipLevelCount = i.mipLevelCount), i.sampleCount !== void 0 && (c.sampleCount = i.sampleCount), i.viewFormats !== void 0 && (c.viewFormats = [...i.viewFormats]), i.kind === "2d-array" && (c.textureBindingViewDimension = "2d-array"), c;
}
var It, _n;
class Sx {
  constructor(n, l = null, s = "owned", c = {}) {
    ne(this, It);
    q(this, "gpu");
    q(this, "adapterInfo");
    q(this, "queue");
    /** @internal — use Buffer.read() and Texture.read() instead */
    q(this, "readback");
    q(this, "isCompatibilityMode");
    q(this, "scopes", []);
    q(this, "ownership");
    q(this, "state", "alive");
    q(this, "lossInfo");
    q(this, "observeLoss", !0);
    q(this, "lossObservers", /* @__PURE__ */ new Set());
    this.gpu = n, this.adapterInfo = l, Object.defineProperty(this, "assertUsable", { value: (m) => Y(this, It, _n).call(this, m) }), Object.defineProperty(this, "onObservedLoss", {
      value: (m) => this.state === "lost" && this.lossInfo ? (m(this.lossInfo), () => {
      }) : !this.observeLoss || this.state !== "alive" ? () => {
      } : (this.lossObservers.add(m), () => {
        this.lossObservers.delete(m);
      })
    }), this.ownership = typeof s == "string" ? s : "owned";
    const f = typeof s == "string" ? c : s;
    this.isCompatibilityMode = f.isCompatibilityMode ?? !1, this.queue = new hx(n.queue, (m) => Y(this, It, _n).call(this, m)), this.readback = new sx(n);
    const d = n.lost;
    d && typeof d.then == "function" && Promise.resolve(d).then((m) => {
      if (!this.observeLoss || this.state !== "alive")
        return;
      this.lossInfo = m, this.state = "lost";
      const v = [...this.lossObservers];
      this.lossObservers.clear();
      for (const w of v)
        try {
          w(m);
        } catch {
        }
    }, () => {
    });
  }
  get limits() {
    return Y(this, It, _n).call(this, "Device.limits"), this.gpu.limits;
  }
  get features() {
    return Y(this, It, _n).call(this, "Device.features"), this.gpu.features;
  }
  createShader(n) {
    Y(this, It, _n).call(this, "Device.createShader");
    const l = typeof n == "string" ? J_(n) : n;
    return new mx(this.gpu.createShaderModule({ code: l.wgsl }), l);
  }
  createTexture(n) {
    Y(this, It, _n).call(this, "Device.createTexture"), vx(n, this.gpu);
    const l = Mb(n);
    return new ga(this, this.gpu.createTexture(wx(l)), l);
  }
  createBuffer(n) {
    Y(this, It, _n).call(this, "Device.createBuffer");
    const l = _x(n);
    l && this.captureError(l);
    const s = l ? dx(Math.max(4, n.size || 4)) : xx(n);
    return new ai(this, this.gpu.createBuffer(s), n);
  }
  /** Wraps a caller-owned GPUBuffer without taking ownership of its native lifetime. */
  wrapBuffer(n) {
    if (Y(this, It, _n).call(this, "Device.wrapBuffer"), !Tx(n))
      throw new Kt({
        code: "VGPU-EXTERNAL-BUFFER-INVALID",
        message: "Device.wrapBuffer requires a GPUBuffer with finite size and usage properties.",
        where: "Device.wrapBuffer",
        fix: "Pass a live GPUBuffer created for this GPUDevice."
      });
    const l = {
      size: n.size,
      usage: Ax(n.usage),
      ...n.label ? { label: n.label } : {}
    };
    return new ai(this, n, l, "external");
  }
  pushErrorScope(n) {
    var l, s;
    Y(this, It, _n).call(this, "Device.pushErrorScope"), this.scopes.push([]), (s = (l = this.gpu).pushErrorScope) == null || s.call(l, n);
  }
  async popErrorScope() {
    var s, c;
    Y(this, It, _n).call(this, "Device.popErrorScope");
    const n = this.scopes.pop(), l = await ((c = (s = this.gpu).popErrorScope) == null ? void 0 : c.call(s));
    return Y(this, It, _n).call(this, "Device.popErrorScope"), (n == null ? void 0 : n[0]) ?? Ex(l) ?? null;
  }
  destroy() {
    if (this.state === "disposed")
      return;
    const n = this.state === "lost";
    this.state = "disposed", this.observeLoss = !1, this.lossObservers.clear(), this.scopes.length = 0, this.readback.destroy(), this.ownership === "owned" && !n && this.gpu.destroy();
  }
  dispose() {
    this.destroy();
  }
  captureError(n) {
    const l = this.scopes.at(-1);
    if (l)
      l.push(n);
    else
      throw n;
  }
}
It = new WeakSet(), _n = function(n) {
  var c, f;
  if (this.state === "alive")
    return;
  if (this.state === "disposed")
    throw new Kt({
      code: "VGPU-DEVICE-DISPOSED",
      message: "The GPU device wrapper has been disposed.",
      where: n,
      fix: "Create a new Gpu instance before performing more work."
    });
  const l = (c = this.lossInfo) == null ? void 0 : c.reason, s = (f = this.lossInfo) == null ? void 0 : f.message;
  throw new Kt({
    code: "VGPU-DEVICE-LOST",
    message: `The GPU device was lost${l ? ` (${l})` : ""}${s ? `: ${s}` : "."}`,
    where: n,
    cause: this.lossInfo,
    fix: "Create a new Gpu with init(), then recreate its resources and restart the loop."
  });
};
function _x(i) {
  return !Number.isFinite(i.size) || i.size <= 0 ? l0("Buffer size must be greater than zero.") : i.usage.length === 0 ? l0("Buffer usage must not be empty.") : null;
}
function l0(i) {
  return new Kt({ code: "VGPU-CORE-INVALID-USAGE", message: i, where: "Device.createBuffer" });
}
function xx(i) {
  return { label: i.label, size: i.size, usage: Cs(i.usage) };
}
function Ex(i) {
  return i ? new Kt({ code: "VGPU-CORE-VALIDATION", message: i.message, where: "GPUDevice.popErrorScope", cause: i }) : null;
}
function Tx(i) {
  if (typeof i != "object" && typeof i != "function" || i === null)
    return !1;
  const n = i;
  return Number.isSafeInteger(n.size) && (n.size ?? -1) >= 0 && Number.isSafeInteger(n.usage) && (n.usage ?? -1) >= 0 && typeof n.destroy == "function";
}
const zx = ["map_read", "map_write", "copy_src", "copy_dst", "index", "vertex", "uniform", "storage", "indirect", "query_resolve"];
function Ax(i) {
  return zx.filter((n) => (i & Cs([n])) !== 0);
}
const Ob = /* @__PURE__ */ new WeakMap(), Mx = /* @__PURE__ */ new WeakMap();
function Nx(i, n) {
  return Ob.set(i, Ox(n)), i;
}
function Do(i) {
  return Ob.get(i);
}
function Rb(i) {
  return Mx.get(i);
}
function Ox(i) {
  return { entries: i.entries.map((n) => ({ ...n })) };
}
class I extends Kh {
}
function Rx(i, n) {
  return new I({
    code: "VGPU-SURFACE-NOT-BINDABLE",
    message: `Binding '${n.name}' (@group(${n.group}) @binding(${n.binding})) in '${i}' cannot use a Surface as an input.`,
    where: `${i}.${n.name}`,
    fix: "Render to an offscreen target and bind that target or its texture. Use Surface only as a render destination.",
    detail: { binding: n.binding, bindingName: n.name }
  });
}
function hh(i, n, l = "resource") {
  return new I({
    code: "VGPU-R1-BINDING-DESTROYED",
    message: `Binding '${n.name}' (@group(${n.group}) @binding(${n.binding})) in '${i}' refers to destroyed resource '${l}'.`,
    where: `${i}.${n.name}`,
    fix: `Create a live resource and call set({ ${n.name}: replacement }). Direct attachment references do not follow target.resize(); bind the Target itself to follow replacements. Re-record bundles that captured the old resource.`,
    detail: { binding: n.binding, bindingName: n.name, resourceName: l }
  });
}
function Cx(i, n, l, s, c, f) {
  const d = n === "vertex" ? "Vertex" : "Fragment", m = n === "vertex" ? "VERTEX" : "FRAGMENT", v = `maxStorageBuffersIn${d}Stage`;
  return new I({
    code: `VGPU-LIMIT-STORAGE-${m}`,
    message: `${d} entry '${l}' in '${i}' uses ${s} storage buffer(s), but device limit ${v} is ${c}.`,
    fix: n === "vertex" ? `Request init({ requiredLimits: { ${v}: ${s} } }) if the adapter supports it, or move vertex data to geometry(gpu, ...) vertex streams.` : `Request init({ requiredLimits: { ${v}: ${s} } }) if the adapter supports it, or reduce fragment storage buffers.`,
    where: `${i}.pipelineLayout`,
    detail: { stage: n, entryPoint: l, count: s, limit: c, bindings: f.map(({ name: w, group: b, binding: y }) => ({ name: w, group: b, binding: y })) }
  });
}
function Dx(i, n, l, s, c) {
  return new I({
    code: "VGPU-SET-TEXTURE-FILTERABILITY",
    message: `${s} (${l}) cannot satisfy filtering texture '${n.name}' @group(${n.group}) @binding(${n.binding}).`,
    fix: "Use a filterable format; request float32-filterable for rgba32float when supported; or use textureLoad without a sampler.",
    where: `${i}.set`,
    detail: { format: l, group: n.group, binding: n.binding, bindingName: n.name, resourceName: s, samplerName: c == null ? void 0 : c.name, samplerGroup: c == null ? void 0 : c.group, samplerBinding: c == null ? void 0 : c.binding }
  });
}
function Ux(i, n) {
  const l = uE(i, n);
  return new I({
    code: "VGPU-R1-BINDING-NEVER-SET",
    message: `Unset \`${n.name}\` @group(${n.group}) @binding(${n.binding}) in '${i}'. Fix: ${l}; or ${i}.group(${n.group}, bindGroup).`,
    where: `${i}.draw`
  });
}
function Cb(i, n) {
  const l = n === "lib" ? "lib-owned by its first JS set()" : "user-owned by its first resource set()", s = n === "lib" ? `Fix: pass a resource from the start: wave.set({ ${i}: new Uniform(gpu.device, { size: 4 }) }).` : `Fix: pass JS values from the first set(): wave.set({ ${i}: jsValue }).`;
  return new I({
    code: "VGPU-R1-OWNERSHIP-FLIP",
    message: `\`${i}\` is ${l}; ownership cannot change. ${s}`,
    where: "set"
  });
}
function $x(i, n) {
  return new I({
    code: "VGPU-R4-GROUP-CLAIMED",
    message: `group ${n} of '${i}' is claimed; set() cannot update it.`,
    fix: `Call set() first, or build from ${i}.layout(${n}); pass dynamic offsets to p.draw().`,
    where: `${i}.set`
  });
}
function Lx(i, n, l, s) {
  return new I({
    code: "VGPU-R4-GROUP-INCOMPATIBLE",
    message: `claimed group ${n} in '${i}' is incompatible: ${l}.`,
    fix: `Build from ${i}.layout(${n}, { dynamicOffsets? }) then call ${i}.group(${n}, bindGroup).`,
    where: `${i}.group`,
    cause: s
  });
}
function ol(i, n, l) {
  return new I({
    code: "VGPU-R4-GROUP-VALIDATION",
    message: `WebGPU rejected claimed group ${n} in '${i}'.`,
    fix: `Build from ${i}.layout(${n}); pass offsets via p.draw(draw, { offsets: { ${n}: [...] } }).`,
    where: `${i}.draw`,
    cause: l,
    detail: { drawLabel: i, group: n }
  });
}
function s0(i, n) {
  return new I({
    code: "VGPU-BLEND-INVALID",
    message: `Invalid blend '${String(n)}' in '${i}'.`,
    fix: 'Use "alpha", "additive", "premultiplied", or { color, alpha? } components.',
    where: "draw"
  });
}
function u0(i, n) {
  return new I({
    code: "VGPU-BLEND-CONSTANT-INVALID",
    message: `Invalid blendConstant in '${i}': ${n}`,
    fix: 'Use [r, g, b, a] finite numbers with a blend whose color or alpha uses "constant"/"one-minus-constant"; omit it to keep the pass default (0, 0, 0, 0).',
    where: "draw"
  });
}
function Db(i, n) {
  return new I({
    code: "VGPU-DRAW-DISPOSED",
    message: `Draw '${i}' has been disposed.`,
    where: `${i}.${n}`,
    fix: "Create a new draw(gpu, ...) or effect(gpu, ...); disposed render units cannot be reused.",
    detail: { label: i }
  });
}
function o0(i, n) {
  return new I({
    code: "VGPU-WRITEMASK-INVALID",
    message: `Invalid writeMask ${n} in '${i}'.`,
    fix: "Use an array of r/g/b/a; omit it for all channels.",
    where: "draw"
  });
}
function mh(i, n, l = "draw") {
  return new I({
    code: "VGPU-COLORS-INVALID",
    message: `Invalid colors in '${i}': ${n}`,
    fix: "Use one { blend?, writeMask? } or null entry per color attachment of the target, aligned by index; omit colors to apply the top-level blend/writeMask to every attachment.",
    where: l
  });
}
function kx(i, n) {
  return new I({
    code: "VGPU-CULL-INVALID",
    message: `Invalid cull '${String(n)}' in '${i}'.`,
    fix: 'Use "none", "front", or "back"; omit it for no culling.',
    where: "draw"
  });
}
function Gx(i, n) {
  return new I({
    code: "VGPU-FRONTFACE-INVALID",
    message: `Invalid frontFace '${String(n)}' in '${i}'.`,
    fix: 'Use "ccw" or "cw"; omit it for counter-clockwise.',
    where: "draw"
  });
}
function c0(i, n) {
  return new I({
    code: "VGPU-UNCLIPPED-DEPTH-INVALID",
    message: `Invalid unclippedDepth in '${i}': ${n}`,
    fix: 'Use a boolean. unclippedDepth: true needs the "depth-clip-control" device feature — request it with init({ requiredFeatures: ["depth-clip-control"] }) on an adapter that supports it. Omit the option to keep depth clipping.',
    where: "draw"
  });
}
function wi(i, n) {
  return new I({
    code: "VGPU-DEPTH-INVALID",
    message: `Invalid depth in '${i}': ${n}`,
    fix: 'Use false or { write?, compare?, bias?, biasSlopeScale?, biasClamp? }; omit it for { write: true, compare: "less-equal" }.',
    where: "draw"
  });
}
function Kr(i, n, l = "draw") {
  return new I({
    code: "VGPU-STENCIL-INVALID",
    message: `Invalid stencil in '${i}': ${n}`,
    fix: `Use { front?, back?, readMask?, writeMask?, ref? } with GPUCompareFunction/GPUStencilOperation faces and u32 masks, against a target whose depth format has a stencil aspect (depth: "depth24plus-stencil8"); omit it for WebGPU's pass-through defaults.`,
    where: l
  });
}
function zo(i, n, l = "draw") {
  return new I({
    code: "VGPU-MULTISAMPLE-INVALID",
    message: `Invalid multisample in '${i}': ${n}`,
    fix: "Use { alphaToCoverage?, mask? }: alphaToCoverage needs a target created with msaa: true, and mask must be an integer in [0, 0xFFFFFFFF] (bits above the target's sampleCount are ignored). Omit multisample for full-coverage defaults.",
    where: l
  });
}
function yo(i, n, l = "draw") {
  return new I({
    code: "VGPU-CONSTANTS-INVALID",
    message: `Invalid constants in '${i}': ${n}`,
    fix: "Key WGSL `override` constants by name, or by the decimal string of N when the declaration has @id(N); values are finite numbers or booleans, converted to the override's WGSL type (bool/i32/u32/f32/f16). Every override without a default value must be provided. Omit constants to keep the WGSL defaults.",
    where: l
  });
}
function ps(i, n, l = "draw") {
  return new I({
    code: "VGPU-ENTRY-INVALID",
    message: `Invalid entry in '${i}': ${n}`,
    fix: "Use a matching stage name: draw { vertex?, fragment? }, effect { fragment? }, compute string. Defaults prefer vs_main/fs_main/cs_main, otherwise first-in-stage.",
    where: l
  });
}
function Xr(i, n, l) {
  return new I({
    code: "VGPU-INDIRECT-INVALID",
    message: `Invalid indirect in '${i}': ${n}`,
    fix: "Pass a storage buffer created with storage(gpu, bytes, { indirect: true }) — bare, or as { buffer, offset? } with a 4-aligned byte offset — sized so the GPU-read arguments fit: 16 bytes for drawIndirect, 20 for drawIndexedIndirect, 12 for dispatchWorkgroupsIndirect. Omit indirect to use CPU-side counts.",
    where: l
  });
}
function Vx() {
  return new I({
    code: "VGPU-PASS-PRESERVE-MSAA",
    message: "clear:false cannot preserve MSAA; use a non-MSAA target.",
    fix: "Use non-MSAA for accumulation.",
    where: "Frame.pass"
  });
}
function f0(i, n = "expected a number in [0, 1].", l = 'Use 1 (default), or 0 with depth: { compare: "greater" } for reversed-Z.') {
  return new I({
    code: "VGPU-PASS-CLEARDEPTH-INVALID",
    message: `clearDepth received ${String(i)}; ${n}`,
    fix: l,
    where: "Frame.pass"
  });
}
function Si(i) {
  return new I({
    code: "VGPU-PASS-VIEWPORT-INVALID",
    message: `Invalid viewport: ${i}`,
    fix: "Use { x?, y?, width, height, minDepth?, maxDepth? } finite numbers within device limits; omit it for the full target.",
    where: "Frame.pass"
  });
}
function Kd(i) {
  return new I({
    code: "VGPU-PASS-SCISSOR-INVALID",
    message: `Invalid scissor: ${i}`,
    fix: "Use [x, y, width, height] non-negative integers with x + width and y + height within the target's current pixel size; omit it for the full target.",
    where: "Frame.pass"
  });
}
function Bx() {
  return new I({
    code: "VGPU-PASS-PRESERVE-CLEARDEPTH",
    message: "clear:false preserves depth; clearDepth cannot apply.",
    fix: "Remove clearDepth, or let the pass clear.",
    where: "Frame.pass"
  });
}
function d0(i) {
  return new I({
    code: "VGPU-PASS-CLEARSTENCIL-INVALID",
    message: `clearStencil ${i}`,
    fix: `Use an integer in [0, 0xFFFFFFFF] on a target whose depth format has a stencil aspect, e.g. depth: "depth24plus-stencil8"; the value is masked to the stencil aspect's bit width.`,
    where: "Frame.pass"
  });
}
function qx() {
  return new I({
    code: "VGPU-PASS-PRESERVE-CLEARSTENCIL",
    message: "clear:false preserves stencil; clearStencil cannot apply.",
    fix: "Remove clearStencil, or let the pass clear.",
    where: "Frame.pass"
  });
}
function Ha(i, n, l = "Frame.pass") {
  return new I({
    code: "VGPU-PASS-DEPTH-READONLY",
    message: `depthReadOnly ${i}`,
    fix: n,
    where: l
  });
}
function Hx() {
  return new I({
    code: "VGPU-PASS-DEPTH-READONLY-MSAA",
    message: `depthReadOnly cannot read an MSAA target's depth: multisampled depth is stored with storeOp "discard", so a read-only pass tests against discarded contents.`,
    fix: "Use a non-MSAA target for read-only depth, or drop depthReadOnly and let the pass own its depth.",
    where: "Frame.pass"
  });
}
function jx(i, n, l = "timer") {
  return new I({
    code: "VGPU-TIMER-INVALID",
    message: `Invalid timer use: ${i}`,
    fix: n,
    where: l
  });
}
function Yx(i, n, l = "visibility") {
  return new I({
    code: "VGPU-VIS-INVALID",
    message: `Invalid visibility use: ${i}`,
    fix: n,
    where: l
  });
}
function Fx() {
  return new I({
    code: "VGPU-QUERY-NO-VISIBILITY",
    message: "occlusion() needs the pass to be opened with a visibility instance; the render pass has no occlusionQuerySet to write into.",
    fix: "Open the pass with f.pass({ target, visibility: vis }, ...) using the visibility(gpu) instance that created the query handle.",
    where: "FramePass.occlusion"
  });
}
function Xx() {
  return new I({
    code: "VGPU-QUERY-NESTED",
    message: "occlusion() cannot nest inside an active occlusion() body; WebGPU allows one active occlusion query per pass at a time.",
    fix: "Encode each occlusion scope sequentially: p.occlusion(a, ...); p.occlusion(b, ...).",
    where: "FramePass.occlusion"
  });
}
function ph(i = "Frame.pass") {
  return new I({
    code: "VGPU-TARGET-REQUIRED",
    message: "Target required. Fix: pass surface(gpu, canvas) or target(gpu, { size }) as { target }.",
    where: i
  });
}
function Ix(i, n, l, s) {
  return new I({ code: i, message: `${i}: ${l}`, fix: s, where: n });
}
function Zh(i, n) {
  return Ix("VGPU-MESH-RANGE-INVALID", i, n, "Use index ranges for indexed geometries, vertex ranges otherwise, within geometry counts.");
}
function Kx(i) {
  return new I({
    code: "VGPU-PIPELINE-LAYOUT-GAP",
    message: `Pipeline bind group ${i} is missing.`,
    fix: "Use consecutive @group() indices starting at 0.",
    where: "pipeline layout"
  });
}
function gs(i, n, l) {
  return new I({
    code: "VGPU-COMPILE-FAILED",
    message: "WebGPU pipeline compilation failed.",
    fix: "Check WGSL, pipeline bindings, device limits, and render target/vertex layouts when applicable.",
    where: i,
    cause: n,
    detail: l ? { signature: l } : void 0
  });
}
function h0(i) {
  return new I({
    code: "VGPU-COMPILE-DISPOSED",
    message: "GPU disposed during pipeline compilation.",
    where: i
  });
}
function vo(i, n) {
  return new I({
    code: "VGPU-COMPILE-SIGNATURE-INVALID",
    message: `Invalid TargetSignature: ${n}`,
    fix: "Pass { colors, depth?, sampleCount?:1|4 } or a Target.",
    where: i
  });
}
function Qx(i) {
  return new I({
    code: "VGPU-TARGET-DEPTH-STENCIL-ONLY",
    message: `depth received '${i}'; stencil-only depth targets are not supported yet.`,
    fix: 'Use a format with a depth aspect such as "depth24plus" or "depth24plus-stencil8".',
    where: "target"
  });
}
function Ub() {
  return new I({
    code: "VGPU-TARGET-SIZE-REQUIRED",
    message: "Target size required. Fix: target(gpu, { size: [w,h] }); update surface-derived targets in onResize.",
    where: "target"
  });
}
function $b(i) {
  return new I({
    code: "VGPU-SURFACE-NOT-IN-FRAME",
    message: "Surface targets are only available inside frame(gpu).",
    fix: "Encode surface draws inside frame(gpu, ...); compile(surface) and bundle(gpu, { target: surface }, ...) can prepare outside a frame.",
    where: i
  });
}
function Zx(i) {
  return new I({
    code: "VGPU-SURFACE-DEPTH-INVALID",
    message: "Surface depth must be false, true, or a depth-aspect texture format.",
    fix: 'Use depth: true, a depth-aspect format such as "depth24plus", or omit depth.',
    where: "surface",
    detail: { actual: typeof i == "string" || typeof i == "number" ? i : void 0, type: typeof i }
  });
}
function Px(i) {
  return new I({
    code: "VGPU-SURFACE-MSAA-INVALID",
    message: "Surface msaa must be false, true, or 4.",
    fix: "Use msaa: false for one sample, msaa: true or msaa: 4 for four samples, or omit msaa.",
    where: "surface",
    detail: { actual: typeof i == "string" || typeof i == "number" ? i : void 0, type: typeof i }
  });
}
function Jx() {
  return new I({
    code: "VGPU-SURFACE-CONTEXT",
    message: "Canvas WebGPU context failed. Fix: check navigator.gpu and remove any existing 2d/webgl context.",
    where: "surface"
  });
}
function Wx(i) {
  return new I({
    code: "VGPU-SURFACE-DUPLICATE",
    message: `Canvas already has surface${i ? ` '${i}'` : ""}. Fix: reuse or dispose it.`,
    where: "surface"
  });
}
function eE(i) {
  return new I({
    code: "VGPU-SURFACE-DISPOSED",
    message: `Surface '${i ?? "surface"}' is disposed. Fix: call surface(gpu, canvas).`,
    where: "surface"
  });
}
function tE() {
  return new I({
    code: "VGPU-SURFACE-AUTORESIZE-UNSUPPORTED",
    message: "autoResize needs clientWidth. Fix: call surface.resize([w,h]) for OffscreenCanvas; onResize still fires.",
    where: "surface"
  });
}
function nE(i) {
  return new I({
    code: "VGPU-SURFACE-RESIZE-REENTRANT",
    message: `Cannot resize this surface${i ? ` '${i}'` : ""} in onResize. Fix: resize derived targets only.`,
    where: "surface.resize"
  });
}
function iE(i) {
  return new I({
    code: "VGPU-CLEAR-COLOR-INVALID",
    message: `Invalid ${i}: expected four finite numbers.`,
    fix: "Assign [r, g, b, a] or a GPUColor object ({ r, g, b, a }).",
    where: i
  });
}
function aE(i) {
  return new I({
    code: "VGPU-CLOCK-DELTA-INVALID",
    message: `clock.advance() received ${String(i)}; expected a finite, non-negative number of seconds.`,
    fix: "Pass the elapsed seconds, e.g. clock(gpu).advance(1 / 60); use frame(gpu) alone to advance with wall-clock time.",
    where: "clock.advance"
  });
}
function rE(i) {
  return new I({
    code: "VGPU-ASYNC-FRAME-CALLBACK",
    message: `${i} callbacks must be synchronous.`,
    where: i,
    fix: "Await preparation before frame()/frameLoop(); keep the frame callback synchronous."
  });
}
function Lb() {
  return new I({
    code: "VGPU-FRAME-REENTRANT",
    message: "Nested frame(gpu) is invalid. Fix: queue work for the next frame.",
    where: "frame"
  });
}
function Qd(i) {
  return new I({
    code: "VGPU-FRAME-CANCELED",
    message: "the frame was canceled; its command encoder was dropped and nothing more can be encoded or submitted on it.",
    fix: "Open a new frame(gpu) for further work; cancel() is the last operation on a frame.",
    where: i
  });
}
function rs(i) {
  return new I({
    code: "VGPU-FRAME-PASS-ACTIVE",
    message: "the frame cannot be canceled while a pass callback is active.",
    fix: "Return from the frame.pass(...) callback first, then call frame.cancel(); this keeps pass descriptor resources alive until the pass is closed.",
    where: i
  });
}
function Zd(i) {
  return new I({
    code: "VGPU-FRAME-SUBMITTED",
    message: "the frame was already submitted; submitted GPU work cannot be canceled.",
    fix: "Call cancel() only on a frame you decided not to submit; the frame you did submit needs no cleanup.",
    where: i
  });
}
function Qt(i, n, l) {
  return new I({
    code: "VGPU-R1-BINDING-INCOMPATIBLE-RESOURCE",
    message: `binding \`${i.name}\` @group(${i.group}) @binding(${i.binding}) needs ${n}.`,
    fix: l,
    where: "set"
  });
}
function Nt(i, n, l) {
  return new I({ code: "VGPU-RING1-UNSUPPORTED", message: n, fix: l, where: i });
}
function lE(i, n) {
  return new I({
    code: "VGPU-SET-VALUE-INVALID",
    message: `Invalid WGSL value at '${i.path}': ${n}.`,
    fix: "Pass the exact reflected structure, vector, matrix, and array shapes; use integral in-range values for i32/u32.",
    where: "set",
    detail: i
  });
}
function m0() {
  return new I({
    code: "VGPU-SHADER-SOURCE-UNPREPARED",
    message: "The renderer requires a prepared ShaderSource v2, but received raw WGSL or a v1 artifact.",
    fix: "Use a compatible @vgpu/wgsl loader, rebuild shader assets, or call prepareShader() from @vgpu/wgsl/prepare.",
    where: "shader source"
  });
}
function sE(i, n) {
  return new I({
    code: "VGPU-SHADER-SOURCE-VERSION",
    message: `ShaderSource version ${i} is unsupported; this runtime supports version 2${n ? ` (producer: ${n})` : ""}.`,
    fix: "Align the shader producer and vgpu runtime versions, then regenerate the artifact.",
    where: "shader source",
    detail: { actual: i, expected: 2, reason: n ? `producer: ${n}` : void 0 }
  });
}
function fa(i, n) {
  return new I({
    code: "VGPU-SHADER-SOURCE-INVALID",
    message: `Invalid ShaderSource field '${i}': ${n}.`,
    fix: "Regenerate the shader artifact with a compatible @vgpu/wgsl producer.",
    where: "shader source",
    detail: { path: i, reason: n }
  });
}
function uE(i, n) {
  switch (n.kind) {
    case "sampler":
      return `${i}.set({${n.name}:sampler(gpu)})`;
    case "texture":
      return `${i}.set({${n.name}:scene.color})`;
    case "buffer":
      return n.addressSpace === "uniform" ? `${i}.set({${n.name}:{ /* values */ }})` : `${i}.set({${n.name}:buffer})`;
    default:
      return `${i}.set({${n.name}:resource})`;
  }
}
function Ze(i, n) {
  i.assertUsable(n);
}
function oE(i) {
  try {
    return Ze(i, "Device"), !0;
  } catch {
    return !1;
  }
}
function gh(i, n, l) {
  i.assertUsable(n, l);
}
function Ko(i) {
  var n, l;
  try {
    return ((l = (n = i.gpu.queue).onSubmittedWorkDone) == null ? void 0 : l.call(n)) ?? Promise.resolve();
  } catch (s) {
    return Promise.reject(s);
  }
}
const p0 = ["scheduler", "resource", "service"];
function Ds(i) {
  return { name: i };
}
const kb = /* @__PURE__ */ new WeakMap();
function cE(i) {
  const n = kb.get(i);
  if (!n)
    throw new I({
      code: "VGPU-GPU-FOREIGN",
      message: "This object was not created by init(); it has no vgpu kernel.",
      fix: "Pass the gpu returned by init() from vgpu, vgpu/node or vgpu/mock.",
      where: "gpu"
    });
  return n;
}
var Ya, Ss, Fa, Wr, Xa, ia, _s, xs, Wn, el;
class fE {
  constructor(n) {
    q(this, "device");
    ne(this, Ya, /* @__PURE__ */ new Map());
    ne(this, Ss, new Map(p0.map((n) => [n, /* @__PURE__ */ new Set()])));
    ne(this, Fa, /* @__PURE__ */ new Set());
    ne(this, Wr, /* @__PURE__ */ new Set());
    ne(this, Xa, /* @__PURE__ */ new Set());
    ne(this, ia, /* @__PURE__ */ new Set());
    ne(this, _s);
    ne(this, xs);
    q(this, "lost");
    ne(this, Wn, !1);
    ne(this, el);
    this.device = n;
    let l;
    this.lost = new Promise((s) => {
      l = s;
    }), ce(this, xs, l), ce(this, _s, hE(n, (s) => {
      if (T(this, Wn) || T(this, el))
        return;
      ce(this, el, s);
      const c = [...T(this, ia)];
      T(this, ia).clear();
      for (const f of c)
        try {
          f();
        } catch {
        }
      T(this, xs).call(this, s);
    }));
  }
  get disposed() {
    return T(this, Wn);
  }
  service(n, l) {
    const s = T(this, Ya).get(n);
    if (s !== void 0)
      return s;
    const c = l(this);
    return T(this, Ya).set(n, c), c;
  }
  peekService(n) {
    return T(this, Ya).get(n);
  }
  own(n, l) {
    const s = T(this, Ss).get(n);
    return s.add(l), () => {
      s.delete(l);
    };
  }
  stopOnLoss(n) {
    return T(this, el) || T(this, Wn) ? (n(), () => {
    }) : (T(this, ia).add(n), () => {
      T(this, ia).delete(n);
    });
  }
  addErrorListener(n) {
    return T(this, Fa).add(n), () => {
      T(this, Fa).delete(n);
    };
  }
  reportError(n) {
    if (T(this, Wn))
      return Promise.resolve();
    const l = Promise.resolve().then(() => {
      const s = [...T(this, Fa)];
      if (!s.length) {
        console.error(n);
        return;
      }
      for (const c of s)
        try {
          c(n);
        } catch (f) {
          console.error(f);
        }
    });
    return this.trackDelivery(l);
  }
  trackDelivery(n) {
    const l = Promise.resolve(n).then(() => {
    }, (s) => {
      console.error(s);
    });
    return T(this, Wr).add(l), l.finally(() => T(this, Wr).delete(l)), l;
  }
  registerSettledSource(n) {
    return T(this, Xa).add(n), () => {
      T(this, Xa).delete(n);
    };
  }
  async settled() {
    const n = !T(this, Wn) && oE(this.device) ? Ko(this.device) : void 0, l = [...T(this, Xa)], s = [
      ...T(this, Wr),
      ...l.flatMap((c) => {
        try {
          return c();
        } catch (f) {
          return [Promise.reject(f)];
        }
      })
    ];
    n && s.push(n), await Promise.allSettled(s);
  }
  dispose() {
    if (!T(this, Wn)) {
      ce(this, Wn, !0), T(this, _s).call(this);
      for (const n of p0) {
        const l = T(this, Ss).get(n);
        for (const s of [...l])
          s();
        l.clear();
      }
      T(this, Ya).clear(), T(this, Xa).clear(), T(this, ia).clear(), T(this, Fa).clear(), this.device.dispose();
    }
  }
}
Ya = new WeakMap(), Ss = new WeakMap(), Fa = new WeakMap(), Wr = new WeakMap(), Xa = new WeakMap(), ia = new WeakMap(), _s = new WeakMap(), xs = new WeakMap(), Wn = new WeakMap(), el = new WeakMap();
function dE(i) {
  const n = new fE(i), l = {
    device: i,
    gpu: i.gpu,
    lost: n.lost,
    get disposed() {
      return n.disposed;
    },
    onError: (s) => n.addErrorListener(s),
    settled: () => n.settled(),
    dispose: () => {
      n.dispose();
    }
  };
  return kb.set(l, n), l;
}
function hE(i, n) {
  return i.onObservedLoss(n);
}
async function mE(i, n = {}, l) {
  return dE(await pE(i, n, l));
}
async function pE(i, n, l) {
  return n.adapter || l ? (n.adapter ?? l()).requestDevice(n) : gE(n);
}
async function gE(i) {
  var c;
  const l = await ((c = globalThis.navigator.gpu) == null ? void 0 : c.requestAdapter({ powerPreference: i.powerPreference }));
  if (!l)
    throw Nt("init", "navigator.gpu.requestAdapter() returned null.");
  X_(l.features, i.requiredFeatures);
  const s = await l.requestDevice({ requiredFeatures: i.requiredFeatures, requiredLimits: i.requiredLimits });
  return new Sx(s, l.info ?? null);
}
const Gb = Symbol("vgpu.bindingResource");
function Ph(i) {
  return typeof (typeof i == "object" && i !== null ? i[Gb] : void 0) == "function" ? i : void 0;
}
const Vb = Symbol("vgpu.surfaceTarget");
function yE(i) {
  return typeof i == "object" && i !== null && i[Vb] === !0;
}
const Bb = Symbol("vgpu.targetSignature");
function qb(i) {
  const n = typeof i == "object" && i !== null ? i[Bb] : void 0;
  return typeof n == "function" ? n.call(i) : void 0;
}
const Ao = Symbol("vgpu.geometry.layoutResolver"), Hb = Symbol("vgpu.geometry.liveness");
function vE(i) {
  return typeof (typeof i == "object" && i !== null ? i[Hb] : void 0) == "function" ? i : void 0;
}
function Ja(i, n) {
  const l = cE(i);
  if (l.disposed)
    throw jb(n);
  return Ze(l.device, n), l;
}
function jb(i) {
  return new I({
    code: "VGPU-GPU-DISPOSED",
    message: `${i}() ran after gpu.dispose(); the device and everything it owned are gone.`,
    fix: "Create resources before disposing the gpu, or init() a new one.",
    where: i
  });
}
function bE(i, n, l, s) {
  const c = i.own("resource", () => l(n));
  return s == null || s(c), n;
}
const wE = 16, Yb = /* @__PURE__ */ new WeakMap();
function SE() {
  const i = /* @__PURE__ */ new WeakMap(), n = {
    records: /* @__PURE__ */ new Map(),
    dependencies: /* @__PURE__ */ new Map(),
    markerRefs: /* @__PURE__ */ new Map(),
    markerFinalizer: new FinalizationRegistry((s) => n.markerRefs.delete(s)),
    finalizer: new FinalizationRegistry((s) => ls(n, s)),
    nextRecord: 1,
    nextMarker: 1,
    maintenanceVisits: 0,
    targetedVisits: 0,
    disposed: !1
  }, l = {
    destroyEpoch: 0,
    marker(s, c, f) {
      let d = i.get(s);
      if (d)
        return d;
      l.maintain(), d = { dependency: c, destroyed: !1 }, i.set(s, d);
      const m = n.nextMarker++, v = new WeakRef(d);
      n.markerRefs.set(m, v), n.markerFinalizer.register(d, m, v);
      const w = new WeakRef(l);
      return d.unsubscribe = _E(f, d, m, v, w), d;
    },
    register(s, c) {
      if (n.disposed || (l.maintain(), c.length === 0))
        return;
      const f = n.nextRecord++, d = {
        id: f,
        target: new WeakRef(s),
        dependencies: [...new Set(c)],
        token: {}
      };
      xE(n, d);
      for (const m of d.dependencies) {
        let v = n.dependencies.get(m);
        v || n.dependencies.set(m, v = /* @__PURE__ */ new Set()), v.add(f);
      }
      return n.finalizer.register(s, f, d.token), f;
    },
    unregister(s) {
      s !== void 0 && ls(n, s);
    },
    invalidate(s, c) {
      l.maintain();
      const f = n.dependencies.get(s);
      if (f)
        for (const d of [...f]) {
          n.targetedVisits += 1;
          const m = n.records.get(d);
          if (!m)
            continue;
          const v = m.target.deref();
          v && c && !c(v) || (v && v.invalidateLifetime(d, s), ls(n, d));
        }
    },
    maintain() {
      if (n.disposed || n.head === void 0)
        return;
      let s = n.cursor ?? n.head;
      for (let c = 0; c < wE && n.head !== void 0; c += 1) {
        const f = n.records.get(s);
        if (!f) {
          s = n.head;
          continue;
        }
        n.maintenanceVisits += 1;
        const d = f.next ?? n.head;
        if (f.target.deref() || ls(n, s), n.head === void 0)
          break;
        s = n.records.has(d) ? d : n.head;
      }
      n.cursor = n.head === void 0 ? void 0 : s;
    },
    dispose() {
      var s, c;
      if (!n.disposed) {
        n.disposed = !0, l.destroyEpoch++;
        for (const f of n.markerRefs.values())
          n.markerFinalizer.unregister(f), (c = (s = f.deref()) == null ? void 0 : s.unsubscribe) == null || c.call(s);
        n.markerRefs.clear();
        for (const f of [...n.records.keys()])
          ls(n, f);
        n.dependencies.clear(), n.head = void 0, n.cursor = void 0;
      }
    }
  };
  return Yb.set(l, n), l;
}
function _E(i, n, l, s, c) {
  return i(() => {
    if (n.destroyed)
      return;
    n.destroyed = !0;
    const f = c.deref(), d = f && Yb.get(f);
    !f || !d || (d.markerFinalizer.unregister(s), d.markerRefs.delete(l), f.destroyEpoch++, f.invalidate(n.dependency));
  });
}
function xE(i, n) {
  if (i.head === void 0)
    n.previous = n.id, n.next = n.id, i.head = n.id, i.cursor = n.id;
  else {
    const l = i.records.get(i.head), s = i.records.get(l.previous);
    n.previous = s.id, n.next = l.id, s.next = n.id, l.previous = n.id;
  }
  i.records.set(n.id, n);
}
function ls(i, n) {
  const l = i.records.get(n);
  if (l) {
    i.finalizer.unregister(l.token);
    for (const s of l.dependencies) {
      const c = i.dependencies.get(s);
      c == null || c.delete(n), (c == null ? void 0 : c.size) === 0 && i.dependencies.delete(s);
    }
    if (l.next === n)
      i.head = void 0, i.cursor = void 0;
    else {
      const s = i.records.get(l.previous), c = i.records.get(l.next);
      s && (s.next = l.next), c && (c.previous = l.previous), i.head === n && (i.head = l.next), i.cursor === n && (i.cursor = l.next);
    }
    i.records.delete(n);
  }
}
const Jh = "uniform-page", EE = 64, TE = 16;
class g0 {
  constructor(n, l, s, c, f, d, m) {
    q(this, "cache");
    q(this, "shard");
    q(this, "group");
    q(this, "layout");
    q(this, "key");
    q(this, "capture");
    q(this, "bindGroup");
    q(this, "record");
    q(this, "used", ++Wh);
    this.cache = n, this.shard = l, this.group = s, this.layout = c, this.key = f, this.capture = d, this.bindGroup = m;
  }
  invalidateLifetime() {
    Mo(this.cache, this);
  }
}
const zE = /* @__PURE__ */ new WeakMap();
let Wh = 0;
function AE() {
  return Wh;
}
function Fb() {
  const i = { lifetime: SE(), shards: /* @__PURE__ */ new WeakMap(), disposed: !1 }, n = {
    lifetime: i.lifetime,
    getOrCreate(l, s, c, f, d, m, v = Xb(f)) {
      let w = i.shards.get(l);
      w || (w = { groups: /* @__PURE__ */ new Map(), lru: /* @__PURE__ */ new Map(), captures: /* @__PURE__ */ new Map() }, i.shards.set(l, w));
      let b = w.groups.get(s);
      b || w.groups.set(s, b = /* @__PURE__ */ new Map());
      let y = b.get(c);
      y || b.set(c, y = /* @__PURE__ */ new Map());
      const x = y.get(v);
      if (x)
        return x.used = ++Wh, x.bindGroup;
      const O = f.some(({ key: j }) => ME(j)), D = new g0(i, new WeakRef(w), s, c, v, O, m());
      if (y.set(v, D), w.lru.set(D, !0), D.record = i.lifetime.register(D, d.map(Pd)), O) {
        let j = w.captures.get(s);
        j || w.captures.set(s, j = /* @__PURE__ */ new Map()), j.set(D, !0), j.size > TE && Mo(i, v0(j));
      }
      return w.lru.size > EE && Mo(i, v0(w.lru)), D.bindGroup;
    },
    marker(l, s, c) {
      return i.lifetime.marker(l, Pd(s), c);
    },
    evictIdentity(l, s) {
      i.lifetime.invalidate(Pd(l), s === void 0 ? void 0 : (c) => !(c instanceof g0) || c.used <= s);
    },
    clearOwner(l, s) {
      i.lifetime.maintain();
      const c = i.shards.get(l);
      if (c) {
        for (const f of [...c.lru.keys()])
          (s === void 0 || f.group === s) && Mo(i, f);
        s === void 0 && i.shards.delete(l);
      }
    },
    dispose() {
      i.disposed || (i.disposed = !0, i.shards = /* @__PURE__ */ new WeakMap(), i.lifetime.dispose());
    }
  };
  return zE.set(n, i), n;
}
const y0 = /* @__PURE__ */ new WeakMap();
function Us(i) {
  if (typeof i == "string" || typeof i == "number")
    return `${typeof i}:${String(i)}`;
  let n = y0.get(i);
  return n === void 0 && (n = `${i.kind}:${i.id}`, "offset" in i && (n += `@${i.offset}+${i.size}`), y0.set(i, n)), n;
}
function Pd(i) {
  return typeof i == "string" || typeof i == "number" ? `${typeof i}:${String(i)}` : `${i.kind}:${i.id}`;
}
function v0(i) {
  let n;
  for (const l of i.keys())
    (!n || l.used < n.used) && (n = l);
  return n;
}
function Xb(i) {
  let n = !0;
  for (let c = 1; c < i.length; c++)
    i[c - 1].binding > i[c].binding && (n = !1);
  const l = n ? i : [...i].sort((c, f) => c.binding - f.binding);
  let s = "";
  for (const { binding: c, key: f } of l) {
    const d = Us(f);
    s += `${c}:${d.length}:${d}`;
  }
  return s;
}
function ME(i) {
  return typeof i == "object" && i.kind === Jh;
}
function Mo(i, n) {
  i.lifetime.unregister(n.record), n.record = void 0;
  const l = n.shard.deref();
  if (!l)
    return;
  const s = l.groups.get(n.group), c = s == null ? void 0 : s.get(n.layout);
  if ((c == null ? void 0 : c.get(n.key)) !== n)
    return;
  c.delete(n.key), l.lru.delete(n);
  const f = n.capture ? l.captures.get(n.group) : void 0;
  f == null || f.delete(n), (f == null ? void 0 : f.size) === 0 && l.captures.delete(n.group), c.size === 0 && s.delete(n.layout), (s == null ? void 0 : s.size) === 0 && l.groups.delete(n.group);
}
function Uo(i, n, l) {
  const s = i[n];
  if (!s)
    throw new I({
      code: "VGPU-REFLECT-ENTRY-METADATA-MISSING",
      message: `Entry point '${i.name}' has no reflected ${n}.`,
      fix: "Pass the reflection from reflectSource()/resolveShader().",
      where: l
    });
  return s;
}
const $o = /* @__PURE__ */ new WeakMap();
function ys(i, n) {
  if (!i.gpu.pushErrorScope || !i.gpu.popErrorScope)
    return;
  i.gpu.pushErrorScope("validation");
  const l = $o.get(i.gpu);
  l ? l.push(n) : $o.set(i.gpu, [n]);
}
function Mn(i) {
  const n = $o.get(i.gpu);
  if (!(n != null && n.length) || !i.gpu.popErrorScope)
    return;
  const l = n.pop();
  return n.length || $o.delete(i.gpu), { context: l, error: i.gpu.popErrorScope() };
}
function Ib(i) {
  const n = [];
  let l = Mn(i);
  for (; l; )
    n.push(l), l = Mn(i);
  return n;
}
function NE(i) {
  const n = Mn(i);
  n && em(n);
}
function Kb(i) {
  for (const n of Ib(i))
    em(n);
}
function cn(i) {
  for (const n of i)
    em(n);
}
function Qb(i, n = [], l = {}) {
  return RE(i, n, l.errorSink ?? CE);
}
function Lo(i, n) {
  return {
    context: i.context,
    error: OE(i.error, n.error)
  };
}
async function OE(i, n) {
  const l = await Promise.allSettled([i, n]);
  for (const c of l)
    if (c.status === "fulfilled" && c.value)
      return c.value;
  const s = l.find((c) => c.status === "rejected");
  if ((s == null ? void 0 : s.status) === "rejected")
    throw s.reason;
  return null;
}
async function RE(i, n, l) {
  await Ko(i);
  for (const s of n)
    try {
      const c = await s.error;
      c && await l(ol(s.context.label, s.context.group, c));
    } catch (c) {
      await l(ol(s.context.label, s.context.group, c));
    }
}
function em(i) {
  i.error.catch(() => {
  });
}
function CE(i) {
  console.error(i);
}
function Zb(i, n, l, s) {
  var c;
  try {
    n.end();
  } catch (f) {
    const d = Ib(i);
    cn(l), cn(d), l.length = 0;
    const m = ((c = d[0]) == null ? void 0 : c.context) ?? s;
    throw m ? ol(m.label, m.group, f) : f;
  }
}
class DE {
  constructor() {
    // Descriptor keys are a finite generated set. Weak values let inert keys outlive an abandoned
    // cache/service on a retained Texture without keeping native view wrappers alive.
    q(this, "views", /* @__PURE__ */ new Map());
    q(this, "registered", /* @__PURE__ */ new WeakSet());
    q(this, "destroyed", !1);
  }
  invalidateLifetime() {
    this.destroyed = !0, this.views.clear();
  }
}
const b0 = /* @__PURE__ */ new WeakMap();
function yh(i, n, l, s) {
  var m;
  const c = UE(i, n);
  if (c.defaultEquivalent)
    return { view: i.view, key: c.key };
  i.view, s.limits;
  let f = b0.get(i);
  if (f || (f = new DE(), b0.set(i, f)), !f.registered.has(l.lifetime)) {
    const v = l.marker(i, i.resourceIdentity, (w) => i.onDestroy(w));
    l.lifetime.register(f, [v.dependency]), f.registered.add(l.lifetime);
  }
  if (f.destroyed)
    return { view: i.createView(n), key: c.key };
  let d = (m = f.views.get(c.key)) == null ? void 0 : m.deref();
  return d || (d = i.createView(n), f.views.set(c.key, new WeakRef(d))), { view: d, key: c.key };
}
function UE(i, n) {
  const l = (n == null ? void 0 : n.dimension) ?? Jd(i), s = (n == null ? void 0 : n.baseMipLevel) ?? 0, c = (n == null ? void 0 : n.mipLevelCount) ?? i.mipLevelCount - s, f = (n == null ? void 0 : n.baseArrayLayer) ?? 0, d = (n == null ? void 0 : n.arrayLayerCount) ?? w0(i, l, f), m = (n == null ? void 0 : n.aspect) ?? "all", v = (n == null ? void 0 : n.usage) === void 0 || n.usage === 0 ? i.gpu.usage : n.usage, w = (n == null ? void 0 : n.swizzle) ?? "rgba", y = { format: (n == null ? void 0 : n.format) ?? "@default", dimension: l, aspect: m, baseMipLevel: s, mipLevelCount: c, baseArrayLayer: f, arrayLayerCount: d, usage: v, swizzle: w }, x = {
    format: "@default",
    dimension: Jd(i),
    aspect: "all",
    baseMipLevel: 0,
    mipLevelCount: i.mipLevelCount,
    baseArrayLayer: 0,
    arrayLayerCount: w0(i, Jd(i), 0),
    usage: i.gpu.usage,
    swizzle: "rgba"
  };
  return { key: JSON.stringify(y), defaultEquivalent: JSON.stringify(y) === JSON.stringify(x) };
}
function Jd(i) {
  return i.kind === "2d-array" ? "2d-array" : i.kind;
}
function w0(i, n, l) {
  return n === "2d-array" || n === "cube" || n === "cube-array" ? i.layers - l : 1;
}
let $E = 1;
const S0 = /* @__PURE__ */ new WeakMap();
function LE(i) {
  return i === null || typeof i != "object" || ArrayBuffer.isView(i) || i instanceof ArrayBuffer || Array.isArray(i) ? !0 : i instanceof ai || i instanceof ga || Ph(i) || Ls(i) || $s(i) ? !1 : !Pb(i);
}
function vh(i) {
  return typeof i != "object" || i === null || Array.isArray(i) || ArrayBuffer.isView(i) || i instanceof ArrayBuffer || i instanceof ai || i instanceof ga || Ph(i) || Ls(i) || $s(i) ? !1 : !Pb(i);
}
function _0(i, n, l) {
  var s;
  tm(i, n, l.sourceHint);
  try {
    return kE(i, n, l);
  } catch (c) {
    const f = c == null ? void 0 : c.code;
    if (f === "VGPU-CORE-TEXTURE-DESTROYED" || f === "VGPU-BUFFER-DISPOSED") {
      const d = f === "VGPU-BUFFER-DISPOSED" ? KE(n) : n instanceof ga ? n.label : (s = Qo(n)) == null ? void 0 : s.color.label;
      throw hh(l.sourceHint, i, d);
    }
    throw c;
  }
}
function kE(i, n, l) {
  var s;
  switch (tm(i, n, l.sourceHint), (s = i.bindingLayout) == null ? void 0 : s.kind) {
    case "buffer":
      return GE(i, n, l);
    case "texture":
      return qE(i, n, l);
    case "sampler":
      return FE(i, n);
    case "storageTexture":
      return HE(i, n, l);
    case "externalTexture":
      throw Qt(i, "external texture", "Pass a compatible GPUExternalTexture.");
    default:
      throw Qt(i, "reflected resource", "Fix shader reflection bindingLayout.");
  }
}
function tm(i, n, l) {
  if (yE(n))
    throw Rx(l, i);
}
function GE(i, n, l) {
  const s = Ph(n);
  if (s)
    return ss(i, s[Gb](i, l.sourceHint), l);
  if (n instanceof ai)
    return gh(n, `${l.sourceHint}.set`), ss(i, {
      resourceLabel: n.options.label ?? n.gpu.label,
      resource: { buffer: n.gpu },
      identity: n.resourceIdentity,
      tracked: [Qr(n, n.resourceIdentity)]
    }, l);
  if (QE(n))
    return gh(n.buffer, `${l.sourceHint}.set`), ss(i, {
      resourceLabel: n.buffer.options.label ?? n.buffer.gpu.label,
      resource: { buffer: n.gpu, offset: 0, size: n.size },
      identity: n.buffer.resourceIdentity,
      tracked: [Qr(n.buffer, n.buffer.resourceIdentity)]
    }, l);
  if ($s(n))
    return ss(i, { resource: n, identity: da(n.buffer) }, l);
  if (Ls(n))
    return ss(i, { resource: { buffer: n }, identity: da(n) }, l);
  throw Qt(i, "buffer", `Pass a compatible Buffer/Uniform: ${i.name}.set({ ${i.name}: gpu.device.createBuffer(...) }).`);
}
function ss(i, n, l) {
  if (!$s(n.resource))
    return n;
  const { buffer: s } = n.resource, c = n.resource.offset === void 0 ? 0 : n.resource.offset, f = n.resource.size === void 0 ? s.size - c : n.resource.size;
  return VE(i, s, c, f, l.device.limits, n.tracked !== void 0), {
    ...n,
    resource: { buffer: s, offset: c, size: f },
    identity: BE(s, c, f),
    underlyingBuffer: s
  };
}
function VE(i, n, l, s, c, f) {
  var j, G, X;
  const d = ((j = i.bindingLayout) == null ? void 0 : j.kind) === "buffer" ? i.bindingLayout.buffer : void 0, m = (d == null ? void 0 : d.type) === "storage" || (d == null ? void 0 : d.type) === "read-only-storage", v = m ? "storage" : "uniform", w = ((G = globalThis.GPUBufferUsage) == null ? void 0 : G[m ? "STORAGE" : "UNIFORM"]) ?? (m ? 128 : 64), b = m ? c.minStorageBufferOffsetAlignment : c.minUniformBufferOffsetAlignment, y = m ? c.maxStorageBufferBindingSize : c.maxUniformBufferBindingSize, x = Math.max((d == null ? void 0 : d.minBindingSize) ?? 0, ((X = i.layout) == null ? void 0 : X.size) ?? 0), O = `Create the buffer with ${v} usage and use a safe integer offset aligned to ${b} bytes plus a positive size from ${Math.max(1, x)} to ${y} bytes within buffer.size.`, D = (P) => {
    throw Qt(i, `a valid ${v} buffer range (${P})`, O);
  };
  if ((n.usage & w) === 0) {
    const P = f ? `Create with usage: ['${v}','copy_dst'].` : O;
    throw Qt(i, `a valid ${v} buffer range (buffer usage is missing ${v})`, P);
  }
  (!Number.isFinite(l) || !Number.isSafeInteger(l) || l < 0) && D("offset must be a non-negative safe integer"), (!Number.isFinite(s) || !Number.isSafeInteger(s) || s <= 0) && D("size must be a positive safe integer"), l > n.size && D("offset exceeds buffer.size"), s > n.size - l && D("offset + size exceeds buffer.size"), l % b !== 0 && D(`offset must be aligned to ${b} bytes`), s < x && D(`size is below the reflected minimum of ${x} bytes`), s > y && D(`size exceeds the granted maximum of ${y} bytes`), m && s % 4 !== 0 && D("storage size must be a multiple of 4 bytes");
}
function BE(i, n, l) {
  return `buffer-range:${JSON.stringify([Us(da(i)), n, l])}`;
}
function qE(i, n, l) {
  var f;
  const s = ((f = i.bindingLayout) == null ? void 0 : f.kind) === "texture" && i.bindingLayout.texture.sampleType === "depth", c = Qo(n);
  if (c) {
    if (s && !c.depth)
      throw Qt(i, "a target with a depth attachment", `Create it with target(gpu, { size, depth: true }) or bind a Texture: set({ ${i.name}: scene.depth }).`);
    const d = s ? c.depth : c.color;
    E0(i, d, l);
    const m = yh(d, T0(d), l.cache, l.device);
    return {
      resourceLabel: d.label,
      resource: m.view,
      identity: d.resourceIdentity,
      cacheIdentity: bh(d.resourceIdentity, m.key),
      tracked: [Qr(c, c.resourceIdentity), Qr(d, d.resourceIdentity)],
      followedTarget: { target: c, depth: s }
    };
  }
  if (n instanceof ga) {
    IE(i, n.usage), E0(i, n, l);
    const d = yh(n, T0(n), l.cache, l.device);
    return { resourceLabel: n.label, resource: d.view, identity: n.resourceIdentity, cacheIdentity: bh(n.resourceIdentity, d.key), tracked: [Qr(n, n.resourceIdentity)] };
  }
  if (nm(n))
    return { resource: n.createView(), identity: n.resourceIdentity ?? da(n) };
  if (typeof n == "object" && n !== null)
    return { resource: n, identity: da(n) };
  throw Qt(i, "texture/target", `Pass a Texture or Target: ${i.name}.set({ ${i.name}: scene.color }) or set({ ${i.name}: scene }).`);
}
function HE(i, n, l) {
  var d;
  const s = ((d = i.bindingLayout) == null ? void 0 : d.kind) === "storageTexture" ? i.bindingLayout.storageTexture : void 0, c = { format: s == null ? void 0 : s.format, viewDimension: (s == null ? void 0 : s.viewDimension) ?? "2d" }, f = `texture(gpu, { kind: "${c.viewDimension}", size${c.viewDimension === "2d-array" ? ", layers" : ""}, format: "${c.format ?? "rgba8unorm"}", usage: ["storage_binding"] })`;
  if (Qo(n))
    throw Qt(i, "a storage texture, not a Target", `Render targets are not storage textures. Create one with ${f} and set({ ${i.name}: texture }).`);
  if (n instanceof ga) {
    jE(i, n, c, f);
    const m = yh(n, x0(c.viewDimension), l.cache, l.device);
    return { resourceLabel: n.label, resource: m.view, identity: n.resourceIdentity, cacheIdentity: bh(n.resourceIdentity, m.key), tracked: [Qr(n, n.resourceIdentity)] };
  }
  if (nm(n))
    return { resource: n.createView(x0(c.viewDimension)), identity: n.resourceIdentity ?? da(n) };
  if (typeof n == "object" && n !== null)
    return { resource: n, identity: da(n) };
  throw Qt(i, "a storage texture", `Pass a Texture from ${f}: set({ ${i.name}: texture }).`);
}
function jE(i, n, l, s) {
  const c = n.label ?? "texture";
  if (!n.usage.includes("storage_binding"))
    throw Qt(i, "a texture with storage_binding usage", `Create it with ${s}; include texture_binding too if you also sample it.`);
  if (l.format && n.format !== l.format)
    throw Qt(i, `format ${l.format}`, `Texture '${c}' is ${n.format}. Create it with ${s} or declare texture_storage_${l.viewDimension.replace("-", "_")}<${n.format}, ...> in WGSL.`);
  const f = YE(l.viewDimension);
  if (f && n.dimension !== f)
    throw Qt(i, `dimension "${f}"`, `Texture '${c}' has kind "${n.kind}". Create it with ${s}.`);
}
function x0(i) {
  return { dimension: i, baseMipLevel: 0, mipLevelCount: 1 };
}
function YE(i) {
  switch (i) {
    case "1d":
      return "1d";
    case "2d":
    case "2d-array":
      return "2d";
    case "3d":
      return "3d";
    default:
      return;
  }
}
function FE(i, n) {
  if (XE(n))
    return { resource: n, identity: da(n) };
  throw Qt(i, "sampler", `Use the cached sampler: set({ ${i.name}: sampler(gpu) }).`);
}
function XE(i) {
  return typeof i != "object" || i === null || i instanceof ai || i instanceof ga ? !1 : !Ls(i) && !$s(i) && !nm(i) && !Qo(i);
}
function IE(i, n) {
  if (!n.includes("texture_binding") && !n.includes("render_attachment"))
    throw Qt(i, "sampled texture", "Use texture_binding usage or a sampleable Target.");
}
function E0(i, n, l) {
  if (!(!l.filterableTexture || l.float32Filterable) && (n.format === "r32float" || n.format === "rg32float" || n.format === "rgba32float"))
    throw Dx(l.sourceHint, i, n.format, n.label ?? "texture", l.pairedSampler);
}
function T0(i) {
  return i.format.includes("stencil") ? { aspect: "depth-only" } : void 0;
}
function Qr(i, n) {
  return { resource: i, identity: n, subscribe: (l) => i.onDestroy(l) };
}
function KE(i) {
  try {
    const n = i instanceof ai ? i : typeof i == "object" && i !== null && "buffer" in i ? i.buffer : void 0;
    return n instanceof ai ? n.options.label ?? n.gpu.label : void 0;
  } catch {
    return;
  }
}
function Qo(i) {
  if (typeof i != "object" || i === null)
    return;
  const n = i;
  if (!(!n.resourceIdentity || !n.color || typeof n.onDestroy != "function"))
    return n;
}
function Pb(i) {
  const n = i;
  return "gpu" in n || "bindGroup" in n || "createView" in n || "resourceIdentity" in n;
}
function da(i) {
  if (typeof i != "object" || i === null)
    return `value:${String(i)}`;
  let n = S0.get(i);
  return n || (n = { kind: "external", id: $E++ }, S0.set(i, n)), n;
}
function bh(i, n) {
  return `texture-view:${JSON.stringify([Us(i), n])}`;
}
function QE(i) {
  return typeof i == "object" && i !== null && "gpu" in i && "size" in i && "buffer" in i && i.buffer instanceof ai;
}
function nm(i) {
  return typeof i == "object" && i !== null && typeof i.createView == "function";
}
function $s(i) {
  return typeof i == "object" && i !== null && "buffer" in i && Ls(i.buffer);
}
function Ls(i) {
  if (typeof i != "object" || i === null)
    return !1;
  const n = i;
  return Number.isSafeInteger(n.size) && n.size >= 0 && typeof n.usage == "number" && typeof n.destroy == "function" && typeof n.mapAsync == "function" && typeof n.getMappedRange == "function" && typeof n.unmap == "function";
}
function ZE(i, n) {
  const l = i instanceof Uint8Array ? i : new Uint8Array(i), s = n instanceof Uint8Array ? n : new Uint8Array(n);
  if (l.byteLength !== s.byteLength)
    return !1;
  for (let c = 0; c < l.byteLength; c++)
    if (l[c] !== s[c])
      return !1;
  return !0;
}
function PE(i, n) {
  JE(i), am(i, n, "$", 0, i.size);
  const l = new ArrayBuffer(i.size);
  return im(new DataView(l), i, 0, n), l;
}
function JE(i) {
  if (i.size === void 0)
    throw Nt("set", `No se puede inferir byteLength para layout runtime-sized '${i.name}'.`);
}
function im(i, n, l, s) {
  if (n.members)
    return WE(i, n.members, l, s);
  eT(i, n, l, s);
}
function WE(i, n, l, s) {
  const c = s;
  for (const f of n)
    im(i, f.layout, l + f.offset, c == null ? void 0 : c[f.name]);
}
function eT(i, n, l, s) {
  switch (n.type.kind) {
    case "scalar":
      return Zo(i, l, n.type.name, s);
    case "atomic":
      return tT(i, l, n.type, s);
    case "vector":
      return nT(i, l, n.type, s);
    case "matrix":
      return iT(i, n, l, s);
    case "array":
      return aT(i, n, l, s);
    default:
      throw Nt("set", `No hay writer para layout ${n.type.kind}.`);
  }
}
function Zo(i, n, l, s) {
  l === "f32" ? i.setFloat32(n, s, !0) : l === "i32" ? i.setInt32(n, s, !0) : l === "u32" || l === "bool" ? i.setUint32(n, l === "bool" ? s ? 1 : 0 : s, !0) : i.setUint16(n, fT(s), !0);
}
function tT(i, n, l, s) {
  Zo(i, n, Wa(l.element), s);
}
function nT(i, n, l, s) {
  const c = s, f = ks(l.element);
  for (let d = 0; d < l.width; d++)
    Zo(i, n + d * f, Wa(l.element), (c == null ? void 0 : c[d]) ?? 0);
}
function iT(i, n, l, s) {
  const c = n.type, f = s, d = ks(c.element), m = n.stride ?? 16;
  for (let v = 0; v < c.columns; v++)
    for (let w = 0; w < c.rows; w++)
      Zo(i, l + v * m + w * d, Wa(c.element), (f == null ? void 0 : f[v * c.rows + w]) ?? 0);
}
function aT(i, n, l, s) {
  var d;
  const c = s, f = n.stride ?? ((d = n.element) == null ? void 0 : d.size) ?? 0;
  if (!n.element)
    throw Nt("set", "Array layout sin element layout.");
  for (let m = 0; m < c.length; m++)
    im(i, n.element, l + m * f, c[m]);
}
function am(i, n, l, s, c) {
  if (i.members) {
    rT(i.members, n, l, s, c);
    return;
  }
  switch (i.type.kind) {
    case "scalar":
      ko(i.type.name, n, l), Go(l, s, ks(i.type), c);
      return;
    case "atomic":
      ko(Wa(i.type.element), n, l), Go(l, s, 4, c);
      return;
    case "vector":
      lT(i.type, n, l, s, c);
      return;
    case "matrix":
      sT(i, n, l, s, c);
      return;
    case "array":
      uT(i, n, l, s, c);
      return;
    default:
      throw Nt("set", `No hay validator para layout ${i.type.kind}.`);
  }
}
function rT(i, n, l, s, c) {
  cT(n) || fn("type", l, "an object", Vo(n));
  const f = new Set(i.map((m) => m.name)), d = Object.keys(n).find((m) => !f.has(m));
  d !== void 0 && fn("unknown-field", `${l}.${d}`, "a declared field", d);
  for (const m of i) {
    const v = `${l}.${m.name}`;
    Object.hasOwn(n, m.name) || fn("missing-field", v, "a required field", "missing"), am(m.layout, n[m.name], v, s + m.offset, c);
  }
}
function lT(i, n, l, s, c) {
  const f = Jb(n, l, i.width), d = Wa(i.element), m = ks(i.element);
  for (let v = 0; v < i.width; v++)
    ko(d, f[v], `${l}[${v}]`), Go(`${l}[${v}]`, s + v * m, m, c);
}
function sT(i, n, l, s, c) {
  const f = i.type, d = f.columns * f.rows, m = Jb(n, l, d), v = Wa(f.element), w = ks(f.element), b = i.stride;
  if (b === void 0)
    throw Nt("set", `Matrix layout '${i.name}' sin stride.`);
  for (let y = 0; y < f.columns; y++)
    for (let x = 0; x < f.rows; x++) {
      const O = y * f.rows + x, D = `${l}[${y}][${x}]`;
      ko(v, m[O], D), Go(D, s + y * b + x * w, w, c);
    }
}
function uT(i, n, l, s, c) {
  const f = Wb(n, l), d = i.type;
  d.count !== void 0 && f.length !== d.count && fn("shape", l, d.count, f.length);
  const m = i.stride;
  if (m === void 0 || !i.element)
    throw Nt("set", `Array layout '${i.name}' sin stride o element layout.`);
  if (i.runtimeSized) {
    const v = oT(m, f.length, l), w = i.size ?? c - s;
    w !== v && fn("extent", l, v, w);
  }
  for (let v = 0; v < f.length; v++)
    am(i.element, f[v], `${l}[${v}]`, s + v * m, c);
}
function ko(i, n, l) {
  if (i === "bool") {
    typeof n != "boolean" && fn("type", l, "bool", Vo(n), i);
    return;
  }
  typeof n != "number" && fn("type", l, i, Vo(n), i), i === "i32" && (!Number.isInteger(n) || n < -2147483648 || n > 2147483647) && fn("integer-range", l, "an integer in [-2147483648, 2147483647]", String(n), i), i === "u32" && (!Number.isInteger(n) || n < 0 || n > 4294967295) && fn("integer-range", l, "an integer in [0, 4294967295]", String(n), i);
}
function Jb(i, n, l) {
  const s = Wb(i, n);
  return s.length !== l && fn("shape", n, l, s.length), s;
}
function Wb(i, n) {
  if (Array.isArray(i) || ArrayBuffer.isView(i) && !(i instanceof DataView) && "length" in i)
    return i;
  fn("type", n, "an array or typed array", Vo(i));
}
function Go(i, n, l, s) {
  (!Number.isSafeInteger(n) || !Number.isSafeInteger(l) || n < 0 || l < 0 || n > s - l) && fn("buffer-range", i, `${l} bytes inside ${s}`, n);
}
function oT(i, n, l) {
  const s = i * n;
  return (!Number.isSafeInteger(i) || i < 0 || !Number.isSafeInteger(s)) && fn("extent", l, "a safe byte extent", String(s)), s;
}
function fn(i, n, l, s, c) {
  const f = i === "shape" ? `expected exactly ${l} values, received ${s}` : i === "missing-field" ? "required field is missing" : i === "unknown-field" ? `field '${s}' is not declared by the layout` : i === "integer-range" ? `${s} is outside the exact ${c} range` : i === "extent" ? `runtime extent requires ${l} bytes, received ${s}` : i === "buffer-range" ? `write at byte ${s} exceeds ${l}` : `expected ${l}, received ${s}`;
  throw lE(c === void 0 ? { reason: i, path: n, expected: l, actual: s } : { reason: i, path: n, expected: l, actual: s, type: c }, f);
}
function cT(i) {
  if (typeof i != "object" || i === null || Array.isArray(i) || ArrayBuffer.isView(i))
    return !1;
  const n = Object.getPrototypeOf(i);
  return n === Object.prototype || n === null;
}
function Vo(i) {
  return i === null ? "null" : Array.isArray(i) ? "array" : ArrayBuffer.isView(i) ? i.constructor.name : typeof i;
}
function ks(i) {
  return Wa(i) === "f16" ? 2 : 4;
}
function Wa(i) {
  if (i.kind !== "scalar")
    throw Nt("set", `Expected scalar, got ${i.kind}`);
  return i.name;
}
function fT(i) {
  const n = new Float32Array(1), l = new Uint32Array(n.buffer);
  n[0] = i;
  const s = l[0], c = s >> 16 & 32768, f = s & 8388607, d = s >> 23 & 255;
  if (d === 255)
    return c | (f ? 32256 : 31744);
  const m = d - 127 + 15;
  if (m >= 31)
    return c | 31744;
  if (m <= 0)
    return m < -10 ? c : c | z0(f | 8388608, 14 - m);
  const v = z0(f, 13);
  if (v === 1024) {
    const w = m + 1;
    return w >= 31 ? c | 31744 : c | w << 10;
  }
  return c | m << 10 | v;
}
function z0(i, n) {
  const l = i >>> n, s = (1 << n) - 1, c = i & s, f = 1 << n - 1;
  return c > f || c === f && (l & 1) === 1 ? l + 1 : l;
}
function Bo(i, n) {
  const l = i.gpu, s = typeof l.pushErrorScope == "function" && typeof l.popErrorScope == "function";
  s && l.pushErrorScope("validation");
  let c = s;
  const f = () => {
    if (!c)
      return Promise.resolve(null);
    c = !1;
    try {
      return l.popErrorScope().then((d) => d, (d) => d);
    } catch (d) {
      return Promise.resolve(d);
    }
  };
  try {
    return { value: n(), error: f() };
  } catch (d) {
    throw f(), d;
  }
}
const rm = /* @__PURE__ */ new WeakMap();
function lm(i, n, l = []) {
  let s;
  try {
    s = Bo(i, n);
  } catch (d) {
    throw d instanceof I ? d : gs("pipeline.setup", d);
  }
  const { value: c, error: f } = s;
  return rm.set(c, { error: Promise.all([wh(l), f]).then((d) => d.find(Boolean) ?? null), claimed: !1 }), c;
}
function wh(i) {
  return Promise.all(i.map((n) => {
    const l = rm.get(n);
    return l && (l.claimed = !0), l == null ? void 0 : l.error;
  })).then((n) => n.find(Boolean) ?? null);
}
async function dT(i, n, l) {
  const s = rm.get(i), c = await (s == null ? void 0 : s.error);
  c && !(s != null && s.claimed) && await l(gs(n, c));
}
function bo(i, n, l, s, c) {
  try {
    const { value: f, error: d } = Bo(i, s);
    return n.push({ error: d, where: l, origin: c }), f;
  } catch (f) {
    throw f instanceof I ? f : ew(l, f);
  }
}
function ew(i, n) {
  return new I({ code: "VGPU-COMPUTE-VALIDATION", message: "WebGPU compute operation failed validation.", where: i, cause: n, fix: "Check pipeline compilation, resource compatibility, dispatch counts, and device limits." });
}
async function hT(i, n) {
  const l = await Promise.all(i.map((c) => {
    var f;
    return (f = c.origin) == null ? void 0 : f.call(c);
  }));
  let s = !1;
  for (const [c, f] of i.entries()) {
    const d = await f.error;
    if (l[c]) {
      s = !0;
      continue;
    }
    d && (!s || f.origin) && (await n(ew(f.where, d)), s = !0);
  }
}
const A0 = /* @__PURE__ */ new WeakMap();
function mT(i, n) {
  const l = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Set(), c = /* @__PURE__ */ new Set(), f = new Set(i.filter((m) => {
    var v;
    return ((v = m.bindingLayout) == null ? void 0 : v.kind) === "texture" && m.bindingLayout.texture.sampleType === "depth";
  }).map((m) => `${m.group}:${m.binding}`));
  for (const m of n) {
    const v = m.stage === "vertex" ? 1 : m.stage === "fragment" ? 2 : 4;
    for (const w of Uo(m, "bindings", "visibility")) {
      const b = `${w.group}:${w.binding}`;
      l.set(b, (l.get(b) ?? 0) | v);
    }
    for (const w of Uo(m, "samplingPairs", "visibility")) {
      if (w.mode !== "filtering")
        continue;
      const b = `${w.texture.group}:${w.texture.binding}`;
      f.has(b) ? c.add(`${w.sampler.group}:${w.sampler.binding}`) : s.add(b);
    }
  }
  const d = (m) => l.get(`${m.group}:${m.binding}`) ?? 0;
  return Object.defineProperty(d, "filterable", { value: s }), Object.defineProperty(d, "nonFilteringSamplers", { value: c }), d;
}
function tw(i, n, l = sm) {
  return i.flatMap((s) => {
    var d, m;
    if (s.group !== n)
      return [];
    const c = l(s), f = `${s.group}:${s.binding}`;
    return c === 0 ? [] : [{ binding: s.binding, visibility: c, ...yT(s, ((d = l.filterable) == null ? void 0 : d.has(f)) ?? !1, ((m = l.nonFilteringSamplers) == null ? void 0 : m.has(f)) ?? !1) }];
  });
}
function pT(i, n, l, s = sm) {
  const c = /* @__PURE__ */ new Map(), f = l.bindings.filter((m) => s(m) !== 0).map((m) => m.group), d = Math.max(-1, ...f);
  for (let m = 0; m <= d; m++)
    c.set(m, gT(i, n, l, m, s));
  return c;
}
function gT(i, n, l, s, c = sm) {
  return nw(i, `${n}.group${s}.bgl`, tw(l.bindings, s, c));
}
function nw(i, n, l) {
  let s = A0.get(i.gpu);
  s || (s = /* @__PURE__ */ new Map(), A0.set(i.gpu, s));
  const c = JSON.stringify(l), f = s.get(c);
  if (f)
    return f;
  const d = Nx(lm(i, () => i.gpu.createBindGroupLayout({ label: n, entries: l })), { entries: l });
  return s.set(c, d), d;
}
function yT(i, n, l) {
  const s = i.bindingLayout;
  if (!s)
    throw Nt("bindGroupLayout", `Binding '${i.name}' does not have a reflected bindingLayout.`);
  return n && s.kind === "texture" && s.texture.sampleType === "unfilterable-float" && !s.texture.multisampled ? { texture: { ...s.texture, sampleType: "float" } } : l && s.kind === "sampler" && s.sampler.type === "filtering" ? { sampler: { type: "non-filtering" } } : vT(s);
}
function vT(i) {
  switch (i.kind) {
    case "buffer":
      return { buffer: { ...i.buffer } };
    case "sampler":
      return { sampler: { ...i.sampler } };
    case "texture":
      return { texture: { ...i.texture } };
    case "storageTexture":
      return { storageTexture: { ...i.storageTexture } };
    case "externalTexture":
      return { externalTexture: {} };
  }
}
function sm(i) {
  const n = globalThis.GPUShaderStage, l = (n == null ? void 0 : n.VERTEX) ?? 1, s = (n == null ? void 0 : n.FRAGMENT) ?? 2, c = (n == null ? void 0 : n.COMPUTE) ?? 4;
  return i.kind === "buffer" ? l | s | c : s | c;
}
const M0 = Object.freeze([]), N0 = /* @__PURE__ */ new WeakMap(), Wd = Symbol("no cleanup failure");
function bT(i) {
  let n = i;
  const l = i.label, s = i.disposedError, c = ST(i.reflection), f = [...i.bindGroupLayouts.keys()].sort((g, E) => g - E), d = /* @__PURE__ */ new Map(), m = {}, v = /* @__PURE__ */ new Map(), w = { fullVerifications: 0, groupPlanBuilds: 0 };
  let b = -1, y = [];
  const x = /* @__PURE__ */ new Map();
  X();
  function O() {
    b = -1, x.clear();
  }
  function D(g) {
    if (!n)
      throw s(g);
    return n;
  }
  function j(g) {
    D("set");
    const E = [];
    for (const [U, k] of Object.entries(g))
      E.push(...P(U, k));
    return E;
  }
  function G(g) {
    var E;
    return ((E = v.get(g.info.group)) == null ? void 0 : E.active.has(g.info.binding)) ?? !1;
  }
  function X() {
    var E;
    const g = D("layout");
    for (const [U, k] of g.bindGroupLayouts) {
      const V = v.get(U);
      if ((V == null ? void 0 : V.layout) === k)
        continue;
      V && (g.cache.clearOwner(m, U), O());
      const F = new Set(((E = Do(k)) == null ? void 0 : E.entries.map((B) => B.binding)) ?? []), Z = g.reflection.bindings.filter((B) => B.group === U && F.has(B.binding));
      v.set(U, { layout: k, active: F, bindings: Z });
    }
  }
  function P(g, E) {
    const U = c.get(g);
    if (U)
      return de(U, g, E);
    const k = _T(g, c, l);
    if (!k)
      throw Nt(`${l}.set`, `Binding '${g}' does not exist in '${l}'.`);
    return ue(k, g, E);
  }
  function de(g, E, U) {
    tm(g.info, U, l), ye(g.info.group);
    const k = O0(g.info, U);
    R0(g, E, k);
    const V = os(g.identity);
    return k === "lib" ? Ee(g, zT(g.libValue, U)) : pe(g, U), g.ownership ?? (g.ownership = k), G(g) ? U0(g, V) : [];
  }
  function ue(g, E, U) {
    ye(g.info.group);
    const k = O0(g.info, U);
    if (R0(g, E, k), xT(g, E, k), k !== "lib")
      throw Nt(`${l}.set`, `Member '${E}' needs a JS value; set resource '${g.info.name}' instead.`);
    const V = os(g.identity), F = g.libValue ?? Sh(vt(g));
    return Ee(g, { ...AT(F), [E]: U }), g.ownership ?? (g.ownership = k), g.memberOwnership.set(E, k), G(g) ? U0(g, V) : [];
  }
  function Ee(g, E) {
    const U = vt(g), k = PE(U, E);
    g.libValue = E, g.buffer || yt(g, U.size), (!g.bytes || !ZE(g.bytes, k)) && (g.bytes = k, g.revision = (g.revision ?? 0) + 1, g.dirtyUniform = !0), (g.liveUniform || g.info.addressSpace !== "uniform") && (g.dirtyUniform = !0, Me(g, !1));
  }
  function Me(g, E) {
    var U;
    (U = g.prepareUniform) == null || U.call(g, E), g.dirtyUniform && (g.buffer.write(g.bytes, 0), g.dirtyUniform = !1), E && (g.liveUniform = !0);
  }
  function se(g) {
    var F, Z;
    const E = D("set"), U = (F = Do(E.bindGroupLayouts.get(g.group))) == null ? void 0 : F.entries.find((B) => B.binding === g.binding), k = E.reflection.entryPoints.flatMap((B) => Uo(B, "samplingPairs", l)).find((B) => B.mode === "filtering" && B.texture.group === g.group && B.texture.binding === g.binding), V = k && E.reflection.bindings.find((B) => B.group === k.sampler.group && B.binding === k.sampler.binding);
    return { device: E.device, cache: E.cache, sourceHint: l, filterableTexture: ((Z = U == null ? void 0 : U.texture) == null ? void 0 : Z.sampleType) === "float", float32Filterable: E.device.features.has("float32-filterable"), pairedSampler: V };
  }
  function pe(g, E) {
    const U = _0(g.info, E, se(g.info));
    tt(g, E, U);
  }
  function tt(g, E, U) {
    var V, F;
    const k = D("set");
    O(), g.resource = U.resource, g.uniformValue = U.uniformValue, g.prepareUniform = U.prepareUniform, g.identity = U.identity, g.cacheIdentity = U.cacheIdentity, g.resourceLabel = U.resourceLabel, g.sourceValue = E, g.followedTarget = U.followedTarget, g.markers = (V = U.tracked) == null ? void 0 : V.map(({ resource: Z, identity: B, subscribe: ee }) => k.cache.marker(Z, B, ee)), g.dependencies = ((F = U.tracked) == null ? void 0 : F.map(({ identity: Z }) => Z)) ?? [], g.underlyingBuffer = U.underlyingBuffer;
  }
  function ot(g, E, U) {
    Ge(g), ET(l, g, E, U);
    const k = d.has(g) ? `claimed-group:${g}` : void 0;
    return d.set(g, E), O(), k;
  }
  function nt(g) {
    var k, V;
    const E = g.followedTarget;
    if (!E)
      return;
    if ((V = (k = g.markers) == null ? void 0 : k[0]) != null && V.destroyed)
      throw hh(l, g.info, g.resourceLabel);
    const U = E.depth ? E.target.depth : E.target.color;
    !U || Us(U.resourceIdentity) === os(g.identity) || tt(g, E.target, _0(g.info, E.target, se(g.info)));
  }
  function Je() {
    var E;
    D("bindingState");
    const g = [];
    for (const U of c.values())
      if (!(!G(U) || d.has(U.info.group) || !U.resource) && (nt(U), U.followedTarget && g.push(U), (E = U.markers) != null && E.some((k) => k.destroyed)))
        throw hh(l, U.info, U.resourceLabel);
    return g;
  }
  function it() {
    const g = D("preflight").cache.lifetime.destroyEpoch;
    if (b === g) {
      for (const E of y)
        nt(E);
      if (b === g)
        return;
    }
    w.fullVerifications++, y = Je();
    for (const E of c.values())
      G(E) && !d.has(E.info.group) && _e(E.info);
    b = g;
  }
  function Vt() {
    var U;
    const g = D("resourceSnapshots");
    it();
    const E = [];
    for (const k of c.values())
      !G(k) || d.has(k.info.group) || (k.info.addressSpace === "uniform" && Me(k, !0), !(!((U = k.markers) != null && U.length) && !k.followedTarget) && E.push({
        lifetime: g.cache.lifetime,
        markers: k.markers ?? [],
        group: k.info.group,
        binding: k.info.binding,
        bindingName: k.info.name,
        bindingKind: k.info.kind,
        capturedIdentity: os(k.identity),
        resourceLabel: k.resourceLabel,
        followedTarget: k.followedTarget
      }));
    return E;
  }
  function Ge(g) {
    const U = D("layout").bindGroupLayouts.get(g);
    if (!U)
      throw Nt(`${l}.layout`, `@group(${g}) does not exist in '${l}'.`);
    return U;
  }
  function Q(g) {
    return D("bindGroups"), it(), f.map((E) => le(E, g));
  }
  function le(g, E) {
    var Oe, Pt;
    const U = D("bindGroups"), k = d.get(g);
    if (k)
      return { group: g, bindGroup: k, offsets: M0, claimValidation: re(k, g) };
    const V = x.get(g);
    if (V)
      return V();
    w.groupPlanBuilds++;
    const F = ((Oe = v.get(g)) == null ? void 0 : Oe.bindings) ?? [], Z = [], B = [], ee = [];
    let $e = !0;
    for (const Nn of F) {
      const Be = _e(Nn), Ei = ((Pt = Be.uniformValue) == null ? void 0 : Pt.call(Be)) ?? (Be.bytes && Nn.addressSpace === "uniform" ? wT(Be) : void 0);
      $e && ($e = !Ei && !Be.uniformValue && !Be.prepareUniform);
      const Rt = E && Ei ? E.capture(Ei, U.cache) : void 0;
      Rt || Me(Be, !1), !Rt && Be.buffer && (Be.mayHaveNativeConsumers = !0), Z.push((Rt == null ? void 0 : Rt.resource) ?? Be.resource), B.push({ binding: Nn.binding, key: (Rt == null ? void 0 : Rt.identity) ?? Be.cacheIdentity ?? Be.identity }), Rt ? ee.push(Rt.identity) : Be.dependencies && ee.push(...Be.dependencies);
    }
    const Bt = Ge(g), Zt = () => U.device.gpu.createBindGroup({
      label: `${l}.group${g}`,
      layout: Bt,
      entries: F.map((Nn, Be) => ({ binding: Nn.binding, resource: Z[Be] }))
    }), bt = Xb(B), Ye = () => ({ group: g, bindGroup: U.cache.getOrCreate(m, g, Bt, B, ee, Zt, bt), offsets: M0 });
    return $e && x.set(g, Ye), Ye();
  }
  function re(g, E) {
    return Rb(g) ? void 0 : { label: l, group: E };
  }
  function _e(g) {
    const E = c.get(g.name);
    if (!(E != null && E.resource) || !E.identity)
      throw Ux(l, g);
    return E;
  }
  function ye(g) {
    if (d.has(g))
      throw $x(l, g);
  }
  function yt(g, E) {
    const U = D("set");
    O(), g.buffer = U.device.createBuffer({ size: E, usage: ["uniform", "copy_dst"], label: `${l}.${g.info.name}` }), g.resource = { buffer: g.buffer.gpu, offset: 0, size: E }, g.identity = g.buffer.resourceIdentity, g.markers = [U.cache.marker(g.buffer, g.buffer.resourceIdentity, (k) => g.buffer.onDestroy(k))], g.dependencies = [g.buffer.resourceIdentity], g.underlyingBuffer = g.buffer.gpu;
  }
  function vt(g) {
    var E;
    if (g.info.kind !== "buffer" || !((E = g.info.layout) != null && E.size))
      throw Nt(`${l}.set`, `Binding '${g.info.name}' needs a compatible resource, not JS.`);
    return g.info.layout;
  }
  const Ot = {
    dispose() {
      const g = n;
      if (!g)
        return;
      n = void 0, N0.set(Ot, { disposedError: s });
      let E = Wd;
      try {
        g.cache.clearOwner(m);
      } catch (U) {
        E = U;
      }
      for (const U of c.values())
        if (!(!U.buffer || U.mayHaveNativeConsumers))
          try {
            U.buffer.destroy();
          } catch (k) {
            E === Wd && (E = k);
          }
      if (c.clear(), d.clear(), v.clear(), x.clear(), y = [], E !== Wd)
        throw E;
    },
    assertUsable: Je,
    preflight: it,
    refreshLayouts: X,
    captureResources: Vt,
    get groups() {
      return D("groups"), f;
    },
    set: j,
    claimGroup: ot,
    layout: Ge,
    bindGroups: Q,
    bindingState(g) {
      D("bindingState");
      const E = c.get(g);
      if (!(!(E != null && E.ownership) || !E.resource || !E.identity))
        return E.buffer && (E.mayHaveNativeConsumers = !0), { info: E.info, ownership: E.ownership, resource: E.resource, identity: E.identity, underlyingBuffer: E.underlyingBuffer };
    }
  };
  return N0.set(Ot, { cache: i.cache, owner: m, stats: w }), Ot;
}
function wT(i) {
  const n = i.ownedValue;
  return n && n.revision === i.revision ? n : i.ownedValue = { owner: i.captureToken, revision: i.revision, bytes: new Uint8Array(i.bytes) };
}
function ST(i) {
  return new Map(i.bindings.map((n) => [n.name, { info: n, memberOwnership: /* @__PURE__ */ new Map(), captureToken: {} }]));
}
function _T(i, n, l) {
  var c, f;
  let s;
  for (const d of n.values())
    if ((f = (c = d.info.layout) == null ? void 0 : c.members) != null && f.some((m) => m.name === i)) {
      if (s)
        throw Nt(`${l}.set`, `Binding member '${i}' is ambiguous in '${l}'; set the complete binding.`);
      s = d;
    }
  return s;
}
function O0(i, n) {
  var l;
  return ((l = i.bindingLayout) == null ? void 0 : l.kind) === "buffer" && LE(n) ? "lib" : "user";
}
function R0(i, n, l) {
  if (i.ownership && i.ownership !== l)
    throw Cb(n, i.ownership);
}
function xT(i, n, l) {
  const s = i.memberOwnership.get(n);
  if (s && s !== l)
    throw Cb(n, s);
}
function ET(i, n, l, s) {
  const c = Rb(l);
  if (!c)
    return;
  const f = Do(s);
  if (!f)
    return;
  const d = TT(f.entries, c.layout.entries);
  if (d)
    throw Lx(i, n, d);
}
function TT(i, n) {
  if (i.length !== n.length)
    return `expected ${i.length} bindings and received ${n.length}`;
  const l = C0(i), s = C0(n);
  for (const [c, f] of l) {
    const d = s.get(c);
    if (!d)
      return `missing @binding(${c})`;
    if (D0(f) !== D0(d))
      return `@binding(${c}) does not match the reflected layout`;
  }
}
function C0(i) {
  return new Map(i.map((n) => [n.binding, n]));
}
function D0(i) {
  return JSON.stringify({
    binding: i.binding,
    visibility: i.visibility,
    buffer: i.buffer,
    sampler: i.sampler,
    texture: i.texture,
    storageTexture: i.storageTexture,
    externalTexture: i.externalTexture ? {} : void 0
  });
}
function U0(i, n) {
  const l = os(i.identity);
  return !l || n === l ? [] : [{
    group: i.info.group,
    binding: i.info.binding,
    bindingName: i.info.name,
    bindingKind: i.info.kind,
    previousIdentity: n,
    newIdentity: l
  }];
}
function os(i) {
  return i === void 0 ? void 0 : Us(i);
}
function zT(i, n) {
  return vh(i) && vh(n) ? { ...i, ...n } : n;
}
function AT(i) {
  return vh(i) ? i : {};
}
function Sh(i) {
  if (i.members)
    return Object.fromEntries(i.members.map((n) => [n.name, Sh(n.layout)]));
  switch (i.type.kind) {
    case "scalar":
    case "atomic":
      return 0;
    case "vector":
      return Array.from({ length: i.type.width }, () => 0);
    case "matrix":
      return Array.from({ length: i.type.columns * i.type.rows }, () => 0);
    case "array": {
      const n = i.element;
      return i.type.count === void 0 || !n ? [] : Array.from({ length: i.type.count }, () => Sh(n));
    }
    default:
      return;
  }
}
const MT = "rgba8unorm", um = Object.freeze([0, 0, 0, 1]);
function qo(i, n) {
  const l = i, s = Array.isArray(i) ? i : [l == null ? void 0 : l.r, l == null ? void 0 : l.g, l == null ? void 0 : l.b, l == null ? void 0 : l.a];
  if (s.length !== 4 || !s.every((c) => typeof c == "number" && Number.isFinite(c)))
    throw iE(n);
  return om(i);
}
function om(i) {
  const n = i;
  return Array.isArray(i) ? [i[0], i[1], i[2], i[3]] : { r: n.r, g: n.g, b: n.b, a: n.a };
}
function No(i) {
  return i.colors ?? [{ format: i.format ?? MT }];
}
function iw(i) {
  return i.depth === !0 ? "depth24plus" : i.depth || void 0;
}
function aw(i) {
  const n = i.msaa;
  if (n === !0 || n === 4)
    return 4;
  if (n === void 0 || n === !1)
    return 1;
  const l = Ub();
  throw l.code = "VGPU-TARGET-MSAA-INVALID", l.message = `msaa received ${n}; WebGPU 1|4; use true`, l;
}
function $0(i, n) {
  if (!Array.isArray(i == null ? void 0 : i.size) || i.size.length !== 2 || !Array.from(i.size).every((s) => Number.isSafeInteger(s) && s > 0))
    throw Ub();
  const l = iw(i);
  if (l === "stencil8")
    throw Qx(l);
  if (aw(i) === 4)
    for (const s of No(i))
      NT(s.format, n);
}
function NT(i, n) {
  if (n.isCompatibilityMode && i === "rgba16float")
    throw Nt("target", "Dawn compatibility mode does not support rgba16float+msaa.", "Use rgba8unorm for MSAA here, or disable msaa.");
}
function rw(i, n, l, s) {
  const c = {
    view: (n ?? i).createView(),
    resolveTarget: n ? i.createView() : void 0,
    loadOp: s ? "load" : "clear",
    storeOp: n ? "discard" : "store"
  };
  return s || (c.clearValue = OT(l)), c;
}
function lw(i, n, l, s, c) {
  if (c) {
    const d = { view: i.createView(), depthReadOnly: !0 };
    return bs(i.format) && (d.stencilReadOnly = !0), d;
  }
  const f = { view: i.createView(), depthLoadOp: n ? "load" : "clear", depthStoreOp: i.sampleCount > 1 ? "discard" : "store" };
  return n || (f.depthClearValue = l ?? 1), i.format && bs(i.format) && (f.stencilLoadOp = n ? "load" : "clear", f.stencilStoreOp = i.sampleCount > 1 ? "discard" : "store", n || (f.stencilClearValue = s ?? 0)), f;
}
function bs(i) {
  return !!i && i.includes("stencil");
}
function OT(i) {
  return Array.isArray(i) ? { r: i[0], g: i[1], b: i[2], a: i[3] } : i;
}
function cs(i, n) {
  return i[0] === n[0] && i[1] === n[1];
}
function ws(i) {
  return typeof i == "object" && i !== null && typeof i.renderPassDescriptor == "function";
}
let L0 = 1, RT = 1;
const k0 = /* @__PURE__ */ new WeakMap(), CT = /* @__PURE__ */ new WeakMap();
function DT(i) {
  var l;
  const n = qb(i);
  return n ? {
    colors: [...n.colors],
    depth: n.depth,
    sampleCount: n.sampleCount ?? 1
  } : ws(i) ? {
    colors: i.colors.map((s) => s.format),
    depth: (l = i.depth) == null ? void 0 : l.format,
    sampleCount: i.sampleCount
  } : typeof i != "object" || i === null ? { colors: [] } : {
    colors: Array.isArray(i.colors) ? [...i.colors] : i.colors ?? [],
    depth: i.depth,
    sampleCount: i.sampleCount ?? 1
  };
}
function sw(i) {
  return `${i.colors.join(",")}:${i.depth ?? "none"}:${i.sampleCount ?? 1}`;
}
function UT(i, n) {
  if (!Array.isArray(i.colors) || i.colors.length === 0)
    throw vo(n, "colors must be a non-empty array.");
  const l = i.colors.find((c) => typeof c != "string" || c.length === 0);
  if (l !== void 0)
    throw vo(n, `colors must contain only GPUTextureFormat strings; received ${String(l)}.`);
  if (i.depth !== void 0 && (typeof i.depth != "string" || i.depth.length === 0))
    throw vo(n, "depth must be a GPUTextureFormat string.");
  const s = i.sampleCount ?? 1;
  if (s !== 1 && s !== 4)
    throw vo(n, `sampleCount must be 1 or 4; received ${String(s)}.`);
}
function $T(i) {
  let n = `${eh(k0, i.vertexModule, () => L0++)}|${eh(k0, i.fragmentModule, () => L0++)}|${eh(CT, i.pipelineLayout, () => RT++)}|${BT(i.vertexBufferLayouts ?? [])}|${sw(i.signature)}`;
  (i.topology || i.stripIndexFormat) && (n += `|${i.topology ?? "triangle-list"}|${i.stripIndexFormat ?? "none"}`), (i.cullMode || i.frontFace) && (n += `|${i.cullMode ?? "none"}|${i.frontFace ?? "ccw"}`), i.unclippedDepth && (n += "|unclipped");
  for (const l of [i.depthKey, i.stencilKey, i.multisampleKey, i.constantsKey, i.entryKey, i.fragmentKey])
    l && (n += `|${l}`);
  return n;
}
function G0(i, n, l, s, c) {
  if (s === void 0) {
    const d = { vertex: "vs_main", fragment: "fs_main", compute: "cs_main" }[l];
    let m;
    for (const v of n)
      if (v.stage === l && (m ?? (m = v), v.name === d))
        return v;
    return m;
  }
  if (typeof s != "string")
    throw ps(i, `${l} received ${_h(s)}; expected an entry point name string.`, c);
  const f = n.find((d) => d.name === s);
  if (!f)
    throw ps(i, `"${s}" matches no entry point in the shader; available entry points: ${V0(n)}.`, c);
  if (f.stage !== l)
    throw ps(i, `"${s}" is a @${f.stage} entry point, not @${l}; available entry points: ${V0(n)}.`, c);
  return f;
}
function V0(i) {
  return i.length ? i.map((n) => `"${n.name}" (@${n.stage})`).join(", ") : "none";
}
function LT(i, n, l, s) {
  if (n !== void 0 && (typeof n != "object" || n === null || Array.isArray(n)))
    throw yo(i, `received ${_h(n)}; expected { overrideNameOrId: number | boolean }.`, s);
  const c = new Map(l.map((d) => [B0(d), d])), f = {};
  for (const [d, m] of Object.entries(n ?? {})) {
    if (!c.has(d))
      throw yo(i, `"${d}" matches no override in the shader; available overrides: ${kT(l)}.`, s);
    if (typeof m == "boolean") {
      f[d] = m ? 1 : 0;
      continue;
    }
    if (typeof m != "number" || !Number.isFinite(m))
      throw yo(i, `"${d}" received ${_h(m)}; use a finite number or a boolean (WebGPU converts the value to the override's WGSL type, and NaN/Infinity fail that conversion).`, s);
    f[d] = m;
  }
  for (const d of l) {
    const m = B0(d);
    if (d.defaultValue === void 0 && !(m in f))
      throw yo(i, `override '${d.name}' has no default value and must be provided; add constants: { "${m}": value }.`, s);
  }
  return Object.keys(f).length === 0 ? {} : { constants: f, constantsKey: GT(f) };
}
function B0(i) {
  return i.id !== void 0 ? String(i.id) : i.name;
}
function kT(i) {
  return i.length ? i.map((n) => n.id !== void 0 ? `"${n.id}" (@id of ${n.name})` : `"${n.name}"`).join(", ") : "none";
}
function GT(i) {
  return `cn~${Object.entries(i).sort(([n], [l]) => n < l ? -1 : n > l ? 1 : 0).map(([n, l]) => `${n}=${l}`).join("~")}`;
}
function _h(i) {
  if (typeof i == "string")
    return `"${i}"`;
  try {
    return JSON.stringify(i) ?? String(i);
  } catch {
    return String(i);
  }
}
function uw(i, n) {
  const l = /* @__PURE__ */ new Map();
  return {
    get(s, c) {
      let f = l.get(s);
      return f || (f = lm(i, () => i.gpu.createShaderModule({ label: c, code: s })), l.set(s, f), n == null || n(f, c)), f;
    },
    dispose() {
      l.clear();
    }
  };
}
function ow(i, n) {
  const l = /* @__PURE__ */ new Map();
  return {
    get(s) {
      const c = qT(s);
      let f = l.get(c);
      return f || (f = lm(i, () => i.gpu.createPipelineLayout({ bindGroupLayouts: HT(s) }), [...s.values()]), l.set(c, f), n == null || n(f, "pipeline.layout")), f;
    },
    dispose() {
      l.clear();
    }
  };
}
function xh(i, n = {}) {
  return new VT(i, n);
}
var kn, aa, Es, Ts, ra, ma, Eh, Th;
class VT {
  constructor(n, l) {
    ne(this, ma);
    q(this, "device");
    ne(this, kn, /* @__PURE__ */ new Map());
    ne(this, aa, /* @__PURE__ */ new Set());
    ne(this, Es);
    ne(this, Ts);
    ne(this, ra, !1);
    var s;
    this.device = n, ce(this, Es, l.errorSink ?? (() => {
    })), ce(this, Ts, (s = l.registerSettledSource) == null ? void 0 : s.call(l, () => [...T(this, aa)]));
  }
  getReady(n) {
    var l;
    return (l = T(this, kn).get(n)) == null ? void 0 : l.pipeline;
  }
  async failure(n) {
    const l = T(this, kn).get(n);
    return await (l == null ? void 0 : l.validation), (l == null ? void 0 : l.failure) ?? null;
  }
  getSync(n, l, s) {
    var m;
    Y(this, ma, Eh).call(this, s.where);
    let c = T(this, kn).get(n);
    if (c != null && c.failure && !s.retry)
      throw c.failure;
    if (c != null && c.pipeline)
      return c.pipeline;
    (!c || c.failure) && (c = { generation: 0 }, T(this, kn).set(n, c));
    const f = c, d = ++f.generation;
    try {
      const { value: v, error: w } = Bo(this.device, l);
      f.pipeline = v;
      const b = Promise.all([wh(s.dependencies ?? []), w]).then(async (y) => {
        var O, D;
        if (T(this, ra) || f.generation !== d)
          return;
        const x = y.find(Boolean);
        if (x) {
          const j = gs(s.where, x, s.signature);
          f.failure = j, f.pipeline = void 0, (O = f.pending) == null || O.reject(j), f.pending = void 0, await T(this, Es).call(this, j);
        } else
          f.validated = !0, (D = f.pending) == null || D.resolve(v), f.pending = void 0;
      });
      return f.validation = b, Y(this, ma, Th).call(this, b), v;
    } catch (v) {
      const w = gs(s.where, v, s.signature);
      throw f.failure = w, (m = f.pending) == null || m.reject(w), f.pending = void 0, w;
    }
  }
  getAsync(n, l, s) {
    Y(this, ma, Eh).call(this, s.where);
    let c = T(this, kn).get(n);
    if (c != null && c.pipeline)
      return c.validated ? Promise.resolve(c.pipeline) : (c.pending ?? (c.pending = q0()), c.pending.promise);
    if (c != null && c.pending)
      return c.pending.promise;
    c = { generation: 0, pending: q0() }, T(this, kn).set(n, c);
    const f = c, d = f.pending, m = ++f.generation;
    let v, w;
    try {
      const y = Bo(this.device, l);
      v = y.value, w = y.error;
    } catch (y) {
      v = Promise.reject(y), w = Promise.resolve(null);
    }
    const b = Promise.all([v.then((y) => ({ value: y }), (y) => ({ cause: y })), wh(s.dependencies ?? []), w]).then(([y, x, O]) => {
      if (T(this, ra) || f.generation !== m)
        return;
      const D = x ?? O ?? ("cause" in y ? y.cause : void 0);
      D || "cause" in y ? (f.failure = gs(s.where, D, s.signature), d.reject(f.failure)) : (f.pipeline = y.value, f.validated = !0, d.resolve(f.pipeline)), f.pending = void 0;
    });
    return Y(this, ma, Th).call(this, b), d.promise;
  }
  dispose() {
    var n, l;
    if (!T(this, ra)) {
      ce(this, ra, !0);
      for (const s of T(this, kn).values())
        (n = s.pending) == null || n.reject(h0("gpu.dispose"));
      T(this, kn).clear(), T(this, aa).clear(), (l = T(this, Ts)) == null || l.call(this);
    }
  }
}
kn = new WeakMap(), aa = new WeakMap(), Es = new WeakMap(), Ts = new WeakMap(), ra = new WeakMap(), ma = new WeakSet(), Eh = function(n) {
  if (T(this, ra))
    throw h0(n);
}, Th = function(n) {
  T(this, aa).add(n), n.then(() => T(this, aa).delete(n), () => T(this, aa).delete(n));
};
function q0() {
  let i, n;
  const l = new Promise((s, c) => {
    i = s, n = c;
  });
  return l.catch(() => {
  }), { promise: l, resolve: i, reject: n };
}
function eh(i, n, l) {
  let s = i.get(n);
  return s || (s = l(), i.set(n, s)), s;
}
function BT(i) {
  return JSON.stringify(i.map((n) => ({
    arrayStride: n.arrayStride,
    stepMode: n.stepMode ?? "vertex",
    attributes: [...n.attributes].map((l) => ({
      shaderLocation: l.shaderLocation,
      offset: l.offset,
      format: l.format
    }))
  })));
}
function qT(i) {
  return JSON.stringify([...i.entries()].map(([n, l]) => ({ group: n, entries: YT(l) })));
}
function HT(i) {
  const n = Math.max(-1, ...i.keys()), l = [];
  for (let s = 0; s <= n; s++)
    l.push(jT(i, s));
  return l;
}
function jT(i, n) {
  const l = i.get(n);
  if (!l)
    throw Kx(n);
  return l;
}
function YT(i) {
  var n;
  return (((n = Do(i)) == null ? void 0 : n.entries) ?? []).map((l) => ({
    binding: l.binding,
    visibility: l.visibility,
    buffer: l.buffer ? { ...l.buffer } : void 0,
    sampler: l.sampler ? { ...l.sampler } : void 0,
    texture: l.texture ? { ...l.texture } : void 0,
    storageTexture: l.storageTexture ? { ...l.storageTexture } : void 0,
    externalTexture: l.externalTexture ? { ...l.externalTexture } : void 0
  }));
}
const FT = Ds("frame-state");
function cm(i) {
  return i.service(FT, XT);
}
function XT() {
  const i = /* @__PURE__ */ new Set();
  let n = H0(), l = !1, s = !1;
  const c = {
    time: 0,
    deltaTime: 0,
    frameCount: 0,
    advanceBy(f) {
      c.deltaTime = f, c.time += f, s = !0;
    },
    tick() {
      if (l)
        throw Lb();
      l = !0;
      try {
        const f = H0();
        s ? s = !1 : (c.deltaTime = Math.max(0, (f - n) / 1e3), c.time += c.deltaTime), n = f, c.frameCount += 1;
        for (const d of [...i])
          d();
      } finally {
        l = !1;
      }
    },
    onAdvance(f) {
      return i.add(f), () => {
        i.delete(f);
      };
    }
  };
  return c;
}
function H0() {
  var i, n;
  return ((n = (i = globalThis.performance) == null ? void 0 : i.now) == null ? void 0 : n.call(i)) ?? Date.now();
}
function IT(i, n, l = {}) {
  const s = Ja(i, "surface"), c = QT(s), f = c.get(n);
  if (f && !f.disposed)
    throw Wx(f.label);
  const d = new cw(s.device, n, l, (w) => {
    c.get(w.canvas) === w && c.delete(w.canvas), m(), v();
  }), m = cm(s).onAdvance(() => d.applyAutoResize()), v = s.own("resource", () => d.dispose());
  return c.set(n, d), d;
}
const KT = Ds("surfaces");
function QT(i) {
  return i.service(KT, () => /* @__PURE__ */ new Map());
}
let fs = 0, fm = 0;
function ZT() {
  return fs > 0;
}
function PT() {
  return fm > 0;
}
function JT() {
  fm += 1;
}
function WT() {
  fm -= 1;
}
function zh(i) {
  return i instanceof cw;
}
var db, zs, Ia, la, As, Ka, Qa, xn, tl, En, sa, ua, ei, ke, ds, fw, dw, Ah, Ln, Mh;
class cw {
  constructor(n, l, s, c) {
    ne(this, ke);
    q(this, "device");
    q(this, "canvas");
    q(this, "options");
    q(this, "unregister");
    q(this, db, !0);
    q(this, "resourceIdentity", Xo("render-target"));
    q(this, "label");
    q(this, "context");
    q(this, "autoResize");
    q(this, "layoutBacked");
    q(this, "format");
    ne(this, zs);
    ne(this, Ia);
    ne(this, la);
    ne(this, As, new Io());
    ne(this, Ka, /* @__PURE__ */ new Set());
    ne(this, Qa, /* @__PURE__ */ new Set());
    ne(this, xn);
    ne(this, tl);
    ne(this, En);
    ne(this, sa);
    ne(this, ua, !1);
    ne(this, ei, !1);
    var v;
    this.device = n, this.canvas = l, this.options = s, this.unregister = c, this.label = s.label, ce(this, tl, s.clearColor === void 0 ? um : qo(s.clearColor, "surface.clearColor"));
    const f = l.getContext("webgpu");
    if (!f)
      throw Jx();
    if (this.context = f, this.layoutBacked = i3(l), s.autoResize === !0 && !this.layoutBacked)
      throw tE();
    this.autoResize = s.autoResize ?? (s.size ? !1 : this.layoutBacked), ce(this, xn, j0(s.dpr)), this.format = s.format ?? r3(), ce(this, Ia, t3(s.depth)), ce(this, la, n3(s.msaa)), ce(this, zs, Object.freeze({ colors: Object.freeze([this.format]), depth: T(this, Ia), sampleCount: T(this, la) }));
    const d = Ba(l), m = a3(l, s, this.layoutBacked, T(this, xn));
    (s.size || this.layoutBacked) && nh(l, m);
    try {
      f.configure({
        device: n.gpu,
        format: this.format,
        alphaMode: s.alphaMode ?? "premultiplied",
        colorSpace: s.colorSpace ?? "srgb",
        usage: l3()
      }), ce(this, En, Y(this, ke, Mh).call(this, m)), ce(this, sa, Object.freeze([...m]));
    } catch (w) {
      try {
        (v = f.unconfigure) == null || v.call(f);
      } catch {
      }
      if (s.size || this.layoutBacked)
        try {
          nh(l, d);
        } catch {
        }
      throw w;
    }
  }
  get gpu() {
    return this.context;
  }
  get size() {
    return Y(this, ke, Ln).call(this), Ba(this.canvas);
  }
  get texelSize() {
    const n = this.size;
    return [1 / n[0], 1 / n[1]];
  }
  get color() {
    return Y(this, ke, Ln).call(this), new ga(this.device, this.context.getCurrentTexture(), {
      kind: "2d",
      size: this.size,
      format: this.format,
      usage: ["render_attachment", "texture_binding", "copy_src"],
      label: this.options.label ? `${this.options.label}.color` : "surface.color"
    }, "external");
  }
  get colors() {
    return [this.color];
  }
  get depth() {
    return Y(this, ke, Ln).call(this), T(this, En).depth;
  }
  get sampleCount() {
    return Y(this, ke, Ln).call(this), T(this, la);
  }
  get dpr() {
    return T(this, xn);
  }
  /** Default clear color of this surface; passes that clear without naming a color use it. */
  get clearColor() {
    return om(T(this, tl));
  }
  set clearColor(n) {
    ce(this, tl, qo(n, "surface.clearColor"));
  }
  get disposed() {
    return T(this, ua);
  }
  [(db = Vb, Bb)]() {
    return Y(this, ke, Ln).call(this), T(this, zs);
  }
  resize(n) {
    if (Y(this, ke, Ln).call(this), T(this, ei))
      throw nE(this.options.label);
    Y(this, ke, ds).call(this, Zr(n), T(this, xn), !0);
  }
  applyAutoResize() {
    if (T(this, ua))
      return;
    if (this.autoResize && this.layoutBacked) {
      const l = j0(this.options.dpr), s = hw(this.canvas, l);
      Y(this, ke, ds).call(this, s, l, !0);
      return;
    }
    const n = Zr(Ba(this.canvas));
    cs(T(this, sa), n) || Y(this, ke, ds).call(this, n, T(this, xn), !1);
  }
  onResize(n) {
    Y(this, ke, Ln).call(this), T(this, Ka).add(n);
    const l = T(this, ei);
    ce(this, ei, !0), fs += 1;
    try {
      n(Y(this, ke, Ah).call(this));
    } finally {
      fs -= 1, ce(this, ei, l);
    }
    return () => {
      T(this, Ka).delete(n);
    };
  }
  onDestroy(n) {
    return Y(this, ke, Ln).call(this), T(this, As).onDestroy(this, n);
  }
  onTexturesRecreated(n) {
    return Y(this, ke, Ln).call(this), T(this, Qa).add(n), () => {
      T(this, Qa).delete(n);
    };
  }
  renderPassDescriptor(n = {}) {
    const { clear: l = [0, 0, 0, 1], preserve: s, clearDepth: c, clearStencil: f, depthReadOnly: d } = n;
    Y(this, ke, Ln).call(this);
    const m = Zr(Ba(this.canvas));
    cs(T(this, sa), m) || Y(this, ke, ds).call(this, m, T(this, xn), !1);
    const v = this.context.getCurrentTexture();
    return {
      colorAttachments: [rw(v, T(this, En).msaaColor, l, s)],
      depthStencilAttachment: T(this, En).depth ? lw(T(this, En).depth, s, c, f, d) : void 0
    };
  }
  dispose() {
    var l, s;
    if (T(this, ua))
      return;
    ce(this, ua, !0);
    try {
      (s = (l = this.context).unconfigure) == null || s.call(l);
    } catch {
    }
    const n = [];
    try {
      this.unregister(this);
    } catch (c) {
      n.push(c);
    }
    T(this, Ka).clear(), T(this, Qa).clear();
    try {
      T(this, As).emit(this);
    } catch (c) {
      n.push(c);
    }
    try {
      th(T(this, En).all);
    } catch (c) {
      n.push(c);
    }
    if (n.length)
      throw n[0];
  }
}
zs = new WeakMap(), Ia = new WeakMap(), la = new WeakMap(), As = new WeakMap(), Ka = new WeakMap(), Qa = new WeakMap(), xn = new WeakMap(), tl = new WeakMap(), En = new WeakMap(), sa = new WeakMap(), ua = new WeakMap(), ei = new WeakMap(), ke = new WeakSet(), ds = function(n, l, s) {
  const c = !cs(T(this, sa), n), f = !cs(Ba(this.canvas), n);
  if (!c && !f) {
    ce(this, xn, l);
    return;
  }
  const d = Object.freeze([...n]), m = c ? Y(this, ke, Mh).call(this, d) : T(this, En), v = T(this, En), w = s && (f || c && v.all.length > 0), b = T(this, ei);
  ce(this, ei, !0), fs += 1;
  try {
    f && nh(this.canvas, d), ce(this, xn, l), ce(this, sa, d), ce(this, En, m);
    const y = [];
    try {
      Y(this, ke, fw).call(this);
    } catch (x) {
      y.push(x);
    }
    if (w)
      try {
        Y(this, ke, dw).call(this);
      } catch (x) {
        y.push(x);
      }
    if (c)
      try {
        th(v.all);
      } catch (x) {
        y.push(x);
      }
    if (y.length)
      throw y[0];
  } finally {
    fs -= 1, ce(this, ei, b);
  }
}, fw = function() {
  const n = [];
  for (const l of [...T(this, Qa)])
    try {
      l();
    } catch (s) {
      n.push(s);
    }
  if (n.length)
    throw n[0];
}, dw = function() {
  const n = Y(this, ke, Ah).call(this), l = [];
  for (const s of [...T(this, Ka)])
    try {
      s(n);
    } catch (c) {
      l.push(c);
    }
  if (l.length)
    throw l[0];
}, Ah = function() {
  const n = Ba(this.canvas);
  return { width: n[0], height: n[1], dpr: T(this, xn), surface: this };
}, Ln = function() {
  if (T(this, ua))
    throw eE(this.options.label);
}, Mh = function(n) {
  const l = [], s = (c) => {
    const f = this.device.createTexture(c);
    return l.push(f), f;
  };
  try {
    const c = T(this, la) === 4 ? s({
      kind: "2d",
      size: n,
      format: this.format,
      usage: ["render_attachment"],
      sampleCount: 4,
      label: this.options.label ? `${this.options.label}.color.msaa` : "surface.color.msaa"
    }) : void 0, f = T(this, Ia) ? s({
      kind: "2d",
      size: n,
      format: T(this, Ia),
      usage: ["render_attachment", "texture_binding"],
      sampleCount: T(this, la),
      label: this.options.label ? `${this.options.label}.depth` : "surface.depth"
    }) : void 0;
    return { msaaColor: c, depth: f, all: l };
  } catch (c) {
    try {
      th(l);
    } catch {
    }
    throw c;
  }
};
const e3 = /* @__PURE__ */ new Set([
  "depth16unorm",
  "depth24plus",
  "depth24plus-stencil8",
  "depth32float",
  "depth32float-stencil8"
]);
function t3(i) {
  if (!(i === void 0 || i === !1)) {
    if (i === !0)
      return "depth24plus";
    if (e3.has(i))
      return i;
    throw Zx(i);
  }
}
function n3(i) {
  if (i === void 0 || i === !1)
    return 1;
  if (i === !0 || i === 4)
    return 4;
  throw Px(i);
}
function th(i) {
  const n = [];
  for (const l of i)
    try {
      l.destroy();
    } catch (s) {
      n.push(s);
    }
  if (n.length)
    throw n[0];
}
function i3(i) {
  return typeof i.clientWidth == "number";
}
function a3(i, n, l, s) {
  return n.size ? Zr(n.size) : l ? hw(i, s) : Zr(Ba(i));
}
function hw(i, n) {
  const l = i;
  return Zr([Math.round(l.clientWidth * n), Math.round(l.clientHeight * n)]);
}
function Ba(i) {
  const n = i;
  return [n.width, n.height];
}
function nh(i, n) {
  const l = i;
  l.width = n[0], l.height = n[1];
}
function Zr(i) {
  return [Math.max(1, Math.floor(i[0])), Math.max(1, Math.floor(i[1]))];
}
function j0(i) {
  const n = globalThis.devicePixelRatio ?? 1;
  return Array.isArray(i) ? Math.min(i[1], Math.max(i[0], n)) : typeof i == "number" ? i : n;
}
function r3() {
  var i, n, l;
  return ((l = (n = (i = globalThis.navigator) == null ? void 0 : i.gpu) == null ? void 0 : n.getPreferredCanvasFormat) == null ? void 0 : l.call(n)) ?? "bgra8unorm";
}
function l3() {
  const i = globalThis.GPUTextureUsage;
  return i ? i.RENDER_ATTACHMENT | i.TEXTURE_BINDING | i.COPY_SRC : void 0;
}
const s3 = {
  drawIndirect: { bytes: 16, args: "4 u32 values: vertexCount, instanceCount, firstVertex, firstInstance" },
  drawIndexedIndirect: { bytes: 20, args: "5 32-bit values: indexCount, instanceCount, firstIndex, baseVertex (signed), firstInstance" },
  dispatchWorkgroupsIndirect: { bytes: 12, args: "3 u32 values: workgroupCountX, workgroupCountY, workgroupCountZ" }
};
function u3(i, n, l, s, c) {
  const f = typeof l == "object" && l !== null ? l.buffer : void 0, d = Y0(l) ? l : Y0(f) ? f : void 0;
  if (!d)
    throw Xr(i, `received ${F0(l)}; expected a StorageBuffer or { buffer, offset? }.`, n);
  gh(d.buffer, n, c);
  const m = d === l ? 0 : l.offset ?? 0;
  if (typeof m != "number" || !Number.isInteger(m) || m < 0)
    throw Xr(i, `offset must be an integer >= 0; received ${F0(m)}.`, n);
  if (m % 4 !== 0)
    throw Xr(i, `offset must be a multiple of 4 (WebGPU requires "indirectOffset is a multiple of 4"); received ${m}.`, n);
  if (!d.buffer.options.usage.includes("indirect"))
    throw Xr(i, `the buffer lacks the "indirect" usage (WebGPU requires "indirectBuffer.usage contains INDIRECT"); create it with storage(gpu, ${d.size}, { indirect: true }).`, n);
  const { bytes: v, args: w } = s3[s];
  if (m + v > d.size)
    throw Xr(i, `${s} reads ${v} bytes (${w}) at offset ${m}, but offset + ${v} = ${m + v} exceeds the buffer size ${d.size}.`, n);
  return { buffer: d.gpu, offset: m };
}
function Y0(i) {
  return typeof i == "object" && i !== null && "gpu" in i && "size" in i && i.buffer instanceof ai;
}
function F0(i) {
  if (typeof i == "string")
    return `"${i}"`;
  try {
    return JSON.stringify(i) ?? String(i);
  } catch {
    return String(i);
  }
}
const Ho = Symbol("vgpu.frame.drawable");
function o3(i) {
  return i == null ? void 0 : i[Ho];
}
const c3 = Symbol("vgpu.frame.bundle");
function f3(i) {
  return i == null ? void 0 : i[c3];
}
const mw = Symbol("vgpu.frame.passAttachment");
function d3(i) {
  return typeof (i == null ? void 0 : i[mw]) == "function" ? i : void 0;
}
const h3 = Symbol("vgpu.frame.compute");
function m3(i) {
  return i == null ? void 0 : i[h3];
}
function p3(i, n) {
  return pw(Ja(i, "sampler")).sampler(n);
}
let X0 = 1;
function g3(i) {
  const n = /* @__PURE__ */ new Map(), l = /* @__PURE__ */ new WeakMap();
  return {
    sampler(s = {}) {
      const c = Nh(s);
      let f = n.get(c);
      return f || (f = i.gpu.createSampler(s), n.set(c, f), l.set(f, { kind: "sampler", id: X0++ })), f;
    },
    identity(s) {
      let c = l.get(s);
      return c || (c = { kind: "sampler", id: X0++ }, l.set(s, c)), c;
    }
  };
}
function Nh(i) {
  if (i === null || typeof i != "object")
    return JSON.stringify(i);
  if (Array.isArray(i))
    return `[${i.map(Nh).join(",")}]`;
  const n = i;
  return `{${Object.keys(n).sort().map((l) => `${JSON.stringify(l)}:${Nh(n[l])}`).join(",")}}`;
}
const y3 = Ds("render-service");
function pw(i) {
  return i.service(y3, v3);
}
function v3(i) {
  const n = i.device, l = Fb(), s = xh(n, {
    errorSink: (y) => i.reportError(y),
    registerSettledSource: (y) => i.registerSettledSource(y)
  }), c = xh(n, { errorSink: (y) => i.reportError(y), registerSettledSource: (y) => i.registerSettledSource(y) }), f = /* @__PURE__ */ new Set(), d = i.registerSettledSource(() => [...f]), m = (y, x) => {
    const O = dT(y, x, (D) => i.reportError(D));
    f.add(O), O.then(() => f.delete(O), () => f.delete(O));
  }, v = uw(n, m), w = ow(n, m), b = g3(n);
  return i.own("service", () => {
    f.clear(), d(), s.dispose(), c.dispose(), v.dispose(), w.dispose(), l.dispose();
  }), { binds: l, pipelines: s, computePipelines: c, shaderModules: v, pipelineLayouts: w, sampler: (y) => b.sampler(y) };
}
const ih = /* @__PURE__ */ new WeakSet();
let hs = !0;
function b3(i) {
  const n = hs;
  hs = !0;
  try {
    return [et(i, "shader", (s) => {
      const c = Ue(s, "functionExports", "functionExports"), f = w3(te(s, "reflection", "reflection"), "reflection");
      return C3(f), {
        wgsl: Pe(s, "wgsl", "wgsl", !0),
        reflection: f,
        sourceChecksum: Pe(s, "sourceChecksum", "sourceChecksum"),
        producer: Pe(s, "producer", "producer"),
        ...c.present ? { functionExports: Gt(c.value, "functionExports", N3) } : {}
      };
    }), hs];
  } finally {
    hs = n;
  }
}
function gw(i) {
  try {
    return Object.isFrozen(i);
  } catch {
    return !1;
  }
}
function yw(i) {
  gw(i) || (hs = !1);
}
function w3(i, n) {
  return et(i, n, (l) => ({
    bindings: Gt(te(l, "bindings", `${n}.bindings`), `${n}.bindings`, S3),
    entryPoints: Gt(te(l, "entryPoints", `${n}.entryPoints`), `${n}.entryPoints`, _3),
    overrides: Gt(te(l, "overrides", `${n}.overrides`), `${n}.overrides`, z3),
    featuresRequired: Gt(te(l, "featuresRequired", `${n}.featuresRequired`), `${n}.featuresRequired`, ww),
    aliases: Gt(te(l, "aliases", `${n}.aliases`), `${n}.aliases`, A3),
    structs: Gt(te(l, "structs", `${n}.structs`), `${n}.structs`, vw),
    hostShareableLayouts: Gt(te(l, "hostShareableLayouts", `${n}.hostShareableLayouts`), `${n}.hostShareableLayouts`, Po)
  }));
}
function S3(i, n) {
  return et(i, n, (l) => {
    const s = Ue(l, "addressSpace", `${n}.addressSpace`), c = Ue(l, "access", `${n}.access`), f = Ue(l, "struct", `${n}.struct`), d = Ue(l, "layout", `${n}.layout`), m = Ue(l, "bindingLayout", `${n}.bindingLayout`);
    return {
      group: dn(te(l, "group", `${n}.group`), `${n}.group`),
      binding: dn(te(l, "binding", `${n}.binding`), `${n}.binding`),
      name: Pe(l, "name", `${n}.name`),
      mangledName: Pe(l, "mangledName", `${n}.mangledName`),
      type: An(te(l, "type", `${n}.type`), `${n}.type`),
      kind: gt(te(l, "kind", `${n}.kind`), `${n}.kind`, ["buffer", "texture", "sampler", "externalTexture", "unknown"]),
      ...s.present ? { addressSpace: gt(s.value, `${n}.addressSpace`, ["function", "private", "workgroup", "uniform", "storage", "handle"]) } : {},
      ...c.present ? { access: gt(c.value, `${n}.access`, ["read", "write", "read_write"]) } : {},
      ...f.present ? { struct: vw(f.value, `${n}.struct`) } : {},
      ...d.present ? { layout: Po(d.value, `${n}.layout`) } : {},
      ...m.present ? { bindingLayout: R3(m.value, `${n}.bindingLayout`) } : {}
    };
  });
}
function _3(i, n) {
  return et(i, n, (l) => {
    const s = gt(te(l, "stage", `${n}.stage`), `${n}.stage`, ["vertex", "fragment", "compute"]), c = Ue(l, "workgroupSize", `${n}.workgroupSize`), f = Ue(l, "inputs", `${n}.inputs`);
    s === "vertex" && !f.present && H(`${n}.inputs`, "vertex entries require input metadata"), s !== "compute" && c.present && H(`${n}.workgroupSize`, "only compute entries may declare a workgroup size");
    const d = c.present ? x3(c.value, `${n}.workgroupSize`) : void 0;
    return s === "compute" && d === void 0 && H(`${n}.workgroupSize`, "compute entries require workgroup metadata"), {
      name: Pe(l, "name", `${n}.name`),
      mangledName: Pe(l, "mangledName", `${n}.mangledName`),
      stage: s,
      ...d ? { workgroupSize: d } : {},
      bindings: Gt(te(l, "bindings", `${n}.bindings`), `${n}.bindings`, Oh),
      samplingPairs: Gt(te(l, "samplingPairs", `${n}.samplingPairs`), `${n}.samplingPairs`, T3),
      ...f.present ? { inputs: Gt(f.value, `${n}.inputs`, E3) } : {}
    };
  });
}
function x3(i, n) {
  const l = Gt(i, n, (s, c) => s === "unresolved" ? Number.NaN : L3(s, c));
  return l.length !== 3 && H(n, "expected exactly three workgroup axes"), l;
}
function E3(i, n) {
  return et(i, n, (l) => ({
    name: Pe(l, "name", `${n}.name`),
    location: dn(te(l, "location", `${n}.location`), `${n}.location`),
    type: An(te(l, "type", `${n}.type`), `${n}.type`)
  }));
}
function Oh(i, n) {
  return et(i, n, (l) => ({
    group: dn(te(l, "group", `${n}.group`), `${n}.group`),
    binding: dn(te(l, "binding", `${n}.binding`), `${n}.binding`)
  }));
}
function T3(i, n) {
  return et(i, n, (l) => ({
    texture: Oh(te(l, "texture", `${n}.texture`), `${n}.texture`),
    sampler: Oh(te(l, "sampler", `${n}.sampler`), `${n}.sampler`),
    mode: gt(te(l, "mode", `${n}.mode`), `${n}.mode`, ["filtering", "comparison"])
  }));
}
function z3(i, n) {
  return et(i, n, (l) => {
    const s = Ue(l, "id", `${n}.id`), c = Ue(l, "defaultValue", `${n}.defaultValue`);
    return {
      name: Pe(l, "name", `${n}.name`),
      mangledName: Pe(l, "mangledName", `${n}.mangledName`),
      ...s.present ? { id: dn(s.value, `${n}.id`) } : {},
      ...c.present ? { defaultValue: qn(c.value, `${n}.defaultValue`) } : {}
    };
  });
}
function A3(i, n) {
  return et(i, n, (l) => ({
    name: Pe(l, "name", `${n}.name`),
    mangledName: Pe(l, "mangledName", `${n}.mangledName`),
    target: An(te(l, "target", `${n}.target`), `${n}.target`)
  }));
}
function vw(i, n) {
  return et(i, n, (l) => ({
    name: Pe(l, "name", `${n}.name`),
    mangledName: Pe(l, "mangledName", `${n}.mangledName`),
    members: Gt(te(l, "members", `${n}.members`), `${n}.members`, M3)
  }));
}
function M3(i, n) {
  return et(i, n, (l) => {
    const s = Ue(l, "align", `${n}.align`), c = Ue(l, "size", `${n}.size`);
    return {
      name: Pe(l, "name", `${n}.name`),
      type: An(te(l, "type", `${n}.type`), `${n}.type`),
      ...s.present ? { align: jo(s.value, `${n}.align`) } : {},
      ...c.present ? { size: dn(c.value, `${n}.size`) } : {}
    };
  });
}
function N3(i, n) {
  return et(i, n, (l) => ({
    name: Pe(l, "name", `${n}.name`),
    resolvedName: Pe(l, "resolvedName", `${n}.resolvedName`),
    parameterNames: Gt(te(l, "parameterNames", `${n}.parameterNames`), `${n}.parameterNames`, ww)
  }));
}
function An(i, n) {
  return et(i, n, (l) => {
    const s = qn(te(l, "kind", `${n}.kind`), `${n}.kind`);
    switch (s) {
      case "scalar":
        return { kind: s, name: gt(te(l, "name", `${n}.name`), `${n}.name`, ["f32", "f16", "i32", "u32", "bool"]) };
      case "atomic":
        return { kind: s, element: An(te(l, "element", `${n}.element`), `${n}.element`) };
      case "vector":
        return { kind: s, width: gt(te(l, "width", `${n}.width`), `${n}.width`, [2, 3, 4]), element: An(te(l, "element", `${n}.element`), `${n}.element`) };
      case "matrix":
        return { kind: s, columns: gt(te(l, "columns", `${n}.columns`), `${n}.columns`, [2, 3, 4]), rows: gt(te(l, "rows", `${n}.rows`), `${n}.rows`, [2, 3, 4]), element: An(te(l, "element", `${n}.element`), `${n}.element`) };
      case "array": {
        const c = Ue(l, "count", `${n}.count`), f = Ue(l, "countExpression", `${n}.countExpression`);
        return { kind: s, element: An(te(l, "element", `${n}.element`), `${n}.element`), ...c.present ? { count: hm(c.value, `${n}.count`) } : {}, ...f.present ? { countExpression: qn(f.value, `${n}.countExpression`) } : {} };
      }
      case "ptr": {
        const c = Ue(l, "access", `${n}.access`);
        return { kind: s, addressSpace: qn(te(l, "addressSpace", `${n}.addressSpace`), `${n}.addressSpace`), element: An(te(l, "element", `${n}.element`), `${n}.element`), ...c.present ? { access: qn(c.value, `${n}.access`) } : {} };
      }
      case "sampler":
        return { kind: s, comparison: mm(te(l, "comparison", `${n}.comparison`), `${n}.comparison`) };
      case "texture": {
        const c = Ue(l, "dimension", `${n}.dimension`), f = Ue(l, "sampleType", `${n}.sampleType`), d = Ue(l, "texelFormat", `${n}.texelFormat`), m = Ue(l, "access", `${n}.access`);
        return {
          kind: s,
          textureKind: qn(te(l, "textureKind", `${n}.textureKind`), `${n}.textureKind`),
          ...c.present ? { dimension: gt(c.value, `${n}.dimension`, ["1d", "2d", "2d_array", "3d", "cube", "cube_array", "multisampled_2d", "depth_2d", "depth_2d_array", "depth_cube", "depth_cube_array", "depth_multisampled_2d"]) } : {},
          ...f.present ? { sampleType: An(f.value, `${n}.sampleType`) } : {},
          ...d.present ? { texelFormat: qn(d.value, `${n}.texelFormat`) } : {},
          ...m.present ? { access: gt(m.value, `${n}.access`, ["read", "write", "read_write"]) } : {}
        };
      }
      case "identifier": {
        const c = Ue(l, "mangledName", `${n}.mangledName`);
        return { kind: s, name: Pe(l, "name", `${n}.name`), ...c.present ? { mangledName: qn(c.value, `${n}.mangledName`) } : {} };
      }
      default:
        return H(`${n}.kind`, `unknown WGSL type '${s}'`);
    }
  });
}
function Po(i, n) {
  return et(i, n, (l) => {
    const s = Ue(l, "size", `${n}.size`), c = Ue(l, "stride", `${n}.stride`), f = Ue(l, "members", `${n}.members`), d = Ue(l, "element", `${n}.element`), m = Ue(l, "runtimeSized", `${n}.runtimeSized`), v = {
      name: Pe(l, "name", `${n}.name`),
      mangledName: Pe(l, "mangledName", `${n}.mangledName`),
      layoutMode: gt(te(l, "layoutMode", `${n}.layoutMode`), `${n}.layoutMode`, ["wgsl-host-shareable-v1"]),
      type: An(te(l, "type", `${n}.type`), `${n}.type`),
      align: jo(te(l, "align", `${n}.align`), `${n}.align`),
      ...s.present ? { size: dn(s.value, `${n}.size`) } : {},
      ...c.present ? { stride: hm(c.value, `${n}.stride`) } : {},
      ...f.present ? { members: Gt(f.value, `${n}.members`, O3) } : {},
      ...d.present ? { element: Po(d.value, `${n}.element`) } : {},
      ...m.present ? { runtimeSized: mm(m.value, `${n}.runtimeSized`) } : {}
    };
    return D3(v, n), v;
  });
}
function O3(i, n) {
  return et(i, n, (l) => {
    const s = Ue(l, "size", `${n}.size`), c = Ue(l, "explicitAlign", `${n}.explicitAlign`), f = Ue(l, "explicitSize", `${n}.explicitSize`);
    return {
      name: Pe(l, "name", `${n}.name`),
      offset: dn(te(l, "offset", `${n}.offset`), `${n}.offset`),
      align: jo(te(l, "align", `${n}.align`), `${n}.align`),
      ...s.present ? { size: dn(s.value, `${n}.size`) } : {},
      type: An(te(l, "type", `${n}.type`), `${n}.type`),
      layout: Po(te(l, "layout", `${n}.layout`), `${n}.layout`),
      ...c.present ? { explicitAlign: jo(c.value, `${n}.explicitAlign`) } : {},
      ...f.present ? { explicitSize: dn(f.value, `${n}.explicitSize`) } : {}
    };
  });
}
function R3(i, n) {
  return et(i, n, (l) => {
    const s = qn(te(l, "kind", `${n}.kind`), `${n}.kind`);
    switch (s) {
      case "buffer":
        return { kind: s, buffer: et(te(l, "buffer", `${n}.buffer`), `${n}.buffer`, (c) => {
          const f = Ue(c, "minBindingSize", `${n}.buffer.minBindingSize`);
          return te(c, "hasDynamicOffset", `${n}.buffer.hasDynamicOffset`) !== !1 && H(`${n}.buffer.hasDynamicOffset`, "prepared layouts require false"), { type: gt(te(c, "type", `${n}.buffer.type`), `${n}.buffer.type`, ["uniform", "storage", "read-only-storage"]), hasDynamicOffset: !1, ...f.present ? { minBindingSize: dn(f.value, `${n}.buffer.minBindingSize`) } : {} };
        }) };
      case "sampler":
        return { kind: s, sampler: et(te(l, "sampler", `${n}.sampler`), `${n}.sampler`, (c) => ({ type: gt(te(c, "type", `${n}.sampler.type`), `${n}.sampler.type`, ["filtering", "non-filtering", "comparison"]) })) };
      case "texture":
        return { kind: s, texture: et(te(l, "texture", `${n}.texture`), `${n}.texture`, (c) => ({ sampleType: gt(te(c, "sampleType", `${n}.texture.sampleType`), `${n}.texture.sampleType`, ["float", "unfilterable-float", "depth", "sint", "uint"]), viewDimension: gt(te(c, "viewDimension", `${n}.texture.viewDimension`), `${n}.texture.viewDimension`, ["1d", "2d", "2d-array", "cube", "cube-array", "3d"]), multisampled: mm(te(c, "multisampled", `${n}.texture.multisampled`), `${n}.texture.multisampled`) })) };
      case "storageTexture":
        return { kind: s, storageTexture: et(te(l, "storageTexture", `${n}.storageTexture`), `${n}.storageTexture`, (c) => ({ access: gt(te(c, "access", `${n}.storageTexture.access`), `${n}.storageTexture.access`, ["write-only", "read-only", "read-write"]), format: Pe(c, "format", `${n}.storageTexture.format`), viewDimension: gt(te(c, "viewDimension", `${n}.storageTexture.viewDimension`), `${n}.storageTexture.viewDimension`, ["1d", "2d", "2d-array", "cube", "cube-array", "3d"]) })) };
      case "externalTexture":
        return { kind: s, externalTexture: et(te(l, "externalTexture", `${n}.externalTexture`), `${n}.externalTexture`, () => ({})) };
      default:
        return H(`${n}.kind`, `unknown binding layout '${s}'`);
    }
  });
}
function C3(i) {
  var f, d, m, v, w;
  const n = /* @__PURE__ */ new Map();
  for (const [b, y] of i.bindings.entries()) {
    const x = So(y);
    if (n.has(x) && H(`reflection.bindings[${b}]`, `duplicate binding coordinate ${x}`), n.set(x, y), y.kind === "buffer") {
      const O = `reflection.bindings[${b}]`, D = y.bindingLayout;
      (D == null ? void 0 : D.kind) !== "buffer" && H(`${O}.bindingLayout`, "does not match binding kind 'buffer'"), y.addressSpace !== "uniform" && y.addressSpace !== "storage" && H(`${O}.addressSpace`, "buffer bindings require a uniform or storage address space"), y.layout || H(`${O}.layout`, "buffer bindings require host-shareable packing metadata");
      const j = y.addressSpace === "uniform" ? "uniform" : y.access === "read" ? "read-only-storage" : "storage";
      D.buffer.type !== j && H(`${O}.bindingLayout.buffer.type`, `does not match ${y.addressSpace}${y.access ? `/${y.access}` : ""} buffer metadata`);
    } else {
      const O = y.kind === "sampler" ? "sampler" : y.kind === "externalTexture" ? "externalTexture" : void 0;
      O && ((f = y.bindingLayout) == null ? void 0 : f.kind) !== O && H(`reflection.bindings[${b}].bindingLayout`, `does not match binding kind '${y.kind}'`), y.kind === "texture" && y.bindingLayout && y.bindingLayout.kind !== "texture" && y.bindingLayout.kind !== "storageTexture" && H(`reflection.bindings[${b}].bindingLayout`, "does not describe a texture binding");
    }
  }
  rh(i.structs, "reflection.structs"), rh(i.aliases, "reflection.aliases"), rh(i.overrides, "reflection.overrides"), $3(i.featuresRequired, "reflection.featuresRequired");
  const l = /* @__PURE__ */ new Set();
  for (const [b, y] of i.entryPoints.entries()) {
    l.has(y.name) && H(`reflection.entryPoints[${b}].name`, `duplicate entry identity '${y.name}'`), l.add(y.name);
    const x = /* @__PURE__ */ new Set();
    for (const [j, G] of (y.bindings ?? []).entries()) {
      const X = So(G);
      n.has(X) || H(`reflection.entryPoints[${b}].bindings[${j}]`, `dangling binding reference ${X}`), x.has(X) && H(`reflection.entryPoints[${b}].bindings[${j}]`, `duplicate binding reference ${X}`), x.add(X);
    }
    const O = /* @__PURE__ */ new Set();
    for (const [j, G] of (y.inputs ?? []).entries())
      O.has(G.location) && H(`reflection.entryPoints[${b}].inputs[${j}].location`, `duplicate vertex input location ${G.location}`), O.add(G.location);
    const D = /* @__PURE__ */ new Set();
    for (const [j, G] of (y.samplingPairs ?? []).entries()) {
      const X = So(G.texture), P = So(G.sampler), de = n.get(X), ue = n.get(P);
      (!x.has(X) || !de) && H(`reflection.entryPoints[${b}].samplingPairs[${j}].texture`, `dangling or inactive texture reference ${X}`), (!x.has(P) || !ue) && H(`reflection.entryPoints[${b}].samplingPairs[${j}].sampler`, `dangling or inactive sampler reference ${P}`), ((d = de.bindingLayout) == null ? void 0 : d.kind) !== "texture" && ((m = de.bindingLayout) == null ? void 0 : m.kind) !== "externalTexture" && H(`reflection.entryPoints[${b}].samplingPairs[${j}].texture`, "reference is not a sampled texture"), ((v = ue.bindingLayout) == null ? void 0 : v.kind) !== "sampler" && H(`reflection.entryPoints[${b}].samplingPairs[${j}].sampler`, "reference is not a sampler"), G.mode === "comparison" != (ue.bindingLayout.sampler.type === "comparison") && H(`reflection.entryPoints[${b}].samplingPairs[${j}].mode`, "does not match the referenced sampler type");
      const Ee = `${X}|${P}|${G.mode}`;
      D.has(Ee) && H(`reflection.entryPoints[${b}].samplingPairs[${j}]`, "duplicate sampling relationship"), D.add(Ee);
    }
  }
  const s = /* @__PURE__ */ new Map();
  for (const b of i.structs)
    s.set(b.name, b), s.set(b.mangledName, b);
  const c = /* @__PURE__ */ new Map();
  for (const b of i.aliases)
    c.set(b.name, b), c.set(b.mangledName, b);
  U3(i, (b, y) => {
    b.kind === "identifier" && !s.has(b.mangledName ?? b.name) && !c.has(b.mangledName ?? b.name) && H(y, `unknown type reference '${b.mangledName ?? b.name}'`);
  });
  for (const [b, y] of i.bindings.entries()) {
    const x = `reflection.bindings[${b}]`, O = Pr(y.type, s, c, /* @__PURE__ */ new Set(), `${x}.type`);
    if (y.struct) {
      const D = s.get(y.struct.mangledName) ?? s.get(y.struct.name);
      (!D || !ii(D, y.struct)) && H(`${x}.struct`, "does not match a canonical reflected struct");
      const j = O.kind === "identifier" ? s.get(O.mangledName ?? O.name) : void 0;
      (!j || !ii(j, y.struct)) && H(`${x}.struct`, "does not match the alias-resolved binding type");
    }
    if (y.layout) {
      (y.layout.name !== y.name || y.layout.mangledName !== y.mangledName) && H(`${x}.layout`, "does not belong to the binding identity");
      const D = i.hostShareableLayouts.find((j) => j.name === y.layout.name && j.mangledName === y.layout.mangledName);
      (!D || !ii(D, y.layout)) && H(`${x}.layout`, "does not match a canonical host-shareable layout"), ii(O, y.layout.type) || H(`${x}.layout.type`, "does not match the alias-resolved binding type"), ((w = y.bindingLayout) == null ? void 0 : w.kind) === "buffer" && y.bindingLayout.buffer.minBindingSize !== y.layout.size && H(`${x}.bindingLayout.buffer.minBindingSize`, "does not match the host-shareable layout size");
    }
  }
  i.hostShareableLayouts.forEach((b, y) => Rh(b, `reflection.hostShareableLayouts[${y}]`, s, c));
}
function D3(i, n) {
  const l = i.element !== void 0 || i.stride !== void 0 || i.members !== void 0;
  switch (i.stride !== void 0 && (i.element || H(`${n}.element`, "stride requires element metadata"), i.stride % i.element.align !== 0 && H(`${n}.stride`, "must be aligned to the element alignment"), i.element.size !== void 0 && i.stride < i.element.size && H(`${n}.stride`, "must not be smaller than the element size")), i.runtimeSized && (i.type.kind !== "array" || i.type.count !== void 0 || i.size !== void 0 || !i.element || i.stride === void 0) && H(`${n}.runtimeSized`, "is inconsistent with runtime-sized array metadata"), (i.type.kind === "array" || i.type.kind === "matrix") && ((!i.element || i.stride === void 0) && H(n, `${i.type.kind} layout requires element and stride metadata`), i.type.kind === "array" && i.type.count !== void 0 && i.size !== i.stride * i.type.count && H(`${n}.size`, "does not match array count and stride")), i.type.kind) {
    case "scalar": {
      i.type.name === "bool" && H(`${n}.type`, "bool is not host-shareable");
      const f = i.type.name === "f16" ? 2 : 4;
      ah(i, n, f, f, l);
      break;
    }
    case "atomic":
      (i.type.element.kind !== "scalar" || i.type.element.name !== "i32" && i.type.element.name !== "u32") && H(`${n}.type.element`, "atomic layout requires i32 or u32 scalar storage"), ah(i, n, 4, 4, l);
      break;
    case "vector": {
      const f = i.type.element;
      (f.kind !== "scalar" || f.name === "bool") && H(`${n}.type.element`, "vector layout requires a numeric scalar");
      const d = f.name === "f16" ? 2 : 4;
      ah(i, n, i.type.width === 2 ? d * 2 : d * 4, d * i.type.width, l);
      break;
    }
    case "matrix": {
      const f = i.type.element;
      (f.kind !== "scalar" || f.name !== "f32" && f.name !== "f16") && H(`${n}.type.element`, "matrix layout requires an f32 or f16 scalar"), (!i.element || i.element.type.kind !== "vector" || i.element.type.width !== i.type.rows || !ii(i.element.type.element, f)) && H(`${n}.element.type`, "does not match the matrix column vector");
      const d = wo(i.element.align, I0(i.element, `${n}.element`));
      i.align !== i.element.align && H(`${n}.align`, "does not match the matrix column alignment"), i.stride !== d && H(`${n}.stride`, "does not match the matrix column stride"), i.size !== d * i.type.columns && H(`${n}.size`, "does not match matrix columns and stride"), i.members && H(`${n}.members`, "matrix layouts cannot contain struct members");
      break;
    }
    case "array": {
      (!i.element || !ii(i.element.type, i.type.element)) && H(`${n}.element.type`, "does not match the array element type");
      const f = wo(i.element.align, I0(i.element, `${n}.element`));
      i.align !== i.element.align && H(`${n}.align`, "does not match the array element alignment"), i.stride !== f && H(`${n}.stride`, "does not match the array element stride"), i.runtimeSized !== (i.type.count === void 0) && H(`${n}.runtimeSized`, "does not match the array count"), i.members && H(`${n}.members`, "array layouts cannot contain struct members");
      break;
    }
    case "identifier":
      (!i.members || i.element || i.stride !== void 0 || i.runtimeSized !== void 0) && H(n, "struct layout shape is incomplete or contains array metadata");
      break;
    default:
      H(`${n}.type`, `type '${i.type.kind}' cannot have a host-shareable layout`);
  }
  if (!i.members)
    return;
  let s = 0, c = 1;
  for (const [f, d] of i.members.entries()) {
    const m = `${n}.members[${f}]`, v = Math.max(d.layout.align, d.explicitAlign ?? 1), w = Math.max(d.layout.size ?? 0, d.explicitSize ?? 0);
    d.align !== v && H(`${m}.align`, "does not match intrinsic/explicit alignment"), d.size !== w && H(`${m}.size`, "does not match intrinsic/explicit size");
    const b = wo(d.align, s);
    d.offset !== b && H(`${m}.offset`, "does not match the aligned preceding bound"), s = d.offset + (d.size ?? 0), d.layout.runtimeSized && f !== i.members.length - 1 && H(m, "runtime-sized arrays must be the final member"), c = Math.max(c, d.align);
  }
  i.align !== c && H(`${n}.align`, "does not match the maximum member alignment"), i.size !== wo(c, s) && H(`${n}.size`, "does not match the rounded containing bound");
}
function Rh(i, n, l, s) {
  var f;
  const c = Pr(i.type, l, s, /* @__PURE__ */ new Set(), `${n}.type`);
  if (c.kind === "identifier") {
    const d = l.get(c.mangledName ?? c.name);
    d || H(`${n}.type`, `unknown struct '${c.mangledName ?? c.name}'`), (!i.members || i.members.length !== d.members.length) && H(`${n}.members`, "does not match the canonical struct member count");
    for (let m = 0; m < d.members.length; m++) {
      const v = d.members[m], w = i.members[m];
      (w.name !== v.name || !ii(w.type, v.type)) && H(`${n}.members[${m}]`, "does not match the canonical struct member"), w.explicitAlign !== v.align && H(`${n}.members[${m}].explicitAlign`, "does not match the canonical struct member align attribute"), w.explicitSize !== v.size && H(`${n}.members[${m}].explicitSize`, "does not match the canonical struct member size attribute");
      const b = Pr(v.type, l, s, /* @__PURE__ */ new Set(), `${n}.members[${m}].type`);
      ii(b, w.layout.type) || H(`${n}.members[${m}].layout.type`, "does not match the resolved member type");
    }
  }
  (f = i.members) == null || f.forEach((d, m) => Rh(d.layout, `${n}.members[${m}].layout`, l, s)), i.element && Rh(i.element, `${n}.element`, l, s);
}
function Pr(i, n, l, s, c) {
  switch (i.kind) {
    case "identifier": {
      const f = i.mangledName ?? i.name;
      if (n.has(f))
        return i;
      const d = l.get(f);
      d || H(c, `unknown type reference '${f}'`), s.has(f) && H(c, `cyclic alias reference '${f}'`), s.add(f);
      try {
        return Pr(d.target, n, l, s, c);
      } finally {
        s.delete(f);
      }
    }
    case "array":
    case "atomic":
    case "vector":
    case "matrix":
    case "ptr":
      return { ...i, element: Pr(i.element, n, l, s, `${c}.element`) };
    case "texture":
      return { ...i, ...i.sampleType ? { sampleType: Pr(i.sampleType, n, l, s, `${c}.sampleType`) } : {} };
    default:
      return i;
  }
}
function ah(i, n, l, s, c) {
  i.align !== l && H(`${n}.align`, `expected intrinsic alignment ${l}`), i.size !== s && H(`${n}.size`, `expected intrinsic size ${s}`), (c || i.runtimeSized !== void 0) && H(n, "leaf layout contains composite metadata");
}
function I0(i, n) {
  return i.size === void 0 && H(`${n}.size`, "element layout must have a fixed size"), i.size;
}
function wo(i, n) {
  return Math.ceil(n / i) * i;
}
function U3(i, n) {
  const l = (c, f) => {
    n(c, f), "element" in c && l(c.element, `${f}.element`), c.kind === "texture" && c.sampleType && l(c.sampleType, `${f}.sampleType`);
  };
  i.bindings.forEach((c, f) => l(c.type, `reflection.bindings[${f}].type`)), i.entryPoints.forEach((c, f) => {
    var d;
    return (d = c.inputs) == null ? void 0 : d.forEach((m, v) => l(m.type, `reflection.entryPoints[${f}].inputs[${v}].type`));
  }), i.aliases.forEach((c, f) => l(c.target, `reflection.aliases[${f}].target`)), i.structs.forEach((c, f) => c.members.forEach((d, m) => l(d.type, `reflection.structs[${f}].members[${m}].type`)));
  const s = (c, f) => {
    var d;
    l(c.type, `${f}.type`), (d = c.members) == null || d.forEach((m, v) => {
      l(m.type, `${f}.members[${v}].type`), s(m.layout, `${f}.members[${v}].layout`);
    }), c.element && s(c.element, `${f}.element`);
  };
  i.hostShareableLayouts.forEach((c, f) => s(c, `reflection.hostShareableLayouts[${f}]`));
}
function rh(i, n) {
  const l = /* @__PURE__ */ new Set(), s = /* @__PURE__ */ new Set();
  for (const [c, f] of i.entries())
    l.has(f.name) && H(`${n}[${c}].name`, `duplicate identity '${f.name}'`), s.has(f.mangledName) && H(`${n}[${c}].mangledName`, `duplicate identity '${f.mangledName}'`), l.add(f.name), s.add(f.mangledName);
}
function $3(i, n) {
  const l = /* @__PURE__ */ new Set();
  for (const [s, c] of i.entries())
    l.has(c) && H(`${n}[${s}]`, `duplicate value '${c}'`), l.add(c);
}
function So(i) {
  return `${i.group}:${i.binding}`;
}
function ii(i, n) {
  if (Object.is(i, n))
    return !0;
  if (typeof i != "object" || i === null || typeof n != "object" || n === null)
    return !1;
  if (Array.isArray(i) || Array.isArray(n))
    return Array.isArray(i) && Array.isArray(n) && i.length === n.length && i.every((c, f) => ii(c, n[f]));
  const l = Object.entries(i), s = Object.entries(n);
  return l.length === s.length && l.every(([c, f]) => Object.hasOwn(n, c) && ii(f, n[c]));
}
function Gt(i, n, l) {
  return Array.isArray(i) || H(n, "expected an array"), yw(i), bw(i, n, () => {
    const s = [];
    for (let c = 0; c < i.length; c++) {
      const f = dm(i, String(c), `${n}[${c}]`);
      f || H(`${n}[${c}]`, "sparse arrays are not allowed"), "value" in f || H(`${n}[${c}]`, "accessor array elements are not allowed"), s.push(l(f.value, `${n}[${c}]`));
    }
    return s;
  });
}
function et(i, n, l) {
  (typeof i != "object" || i === null || Array.isArray(i)) && H(n, "expected a plain data object"), yw(i);
  let s;
  try {
    s = Object.getPrototypeOf(i);
  } catch {
    return H(n, "could not inspect object prototype");
  }
  return s !== Object.prototype && s !== null && H(n, "expected a plain data object"), bw(i, n, () => l(i));
}
function bw(i, n, l) {
  ih.has(i) && H(n, "cyclic metadata is not allowed"), ih.add(i);
  try {
    return l();
  } finally {
    ih.delete(i);
  }
}
function te(i, n, l) {
  const s = dm(i, n, l);
  return s || H(l, "missing required own data property"), "value" in s || H(l, "accessor properties are not allowed"), s.value === void 0 && H(l, "undefined is not JSON-compatible"), s.value;
}
function Ue(i, n, l) {
  const s = dm(i, n, l);
  return s ? ("value" in s || H(l, "accessor properties are not allowed"), s.value === void 0 && H(l, "optional undefined properties must be omitted"), { present: !0, value: s.value }) : { present: !1 };
}
function dm(i, n, l) {
  try {
    return Object.getOwnPropertyDescriptor(i, n);
  } catch {
    return H(l, "could not read its own property descriptor");
  }
}
function Pe(i, n, l, s = !1) {
  const c = te(i, n, l);
  return s && typeof c == "string" ? c : qn(c, l);
}
function ww(i, n) {
  return qn(i, n);
}
function qn(i, n) {
  return (typeof i != "string" || i.length === 0) && H(n, "expected a nonempty string"), i;
}
function L3(i, n) {
  return (typeof i != "number" || !Number.isFinite(i)) && H(n, "expected a finite number or 'unresolved'"), i;
}
function dn(i, n) {
  return (typeof i != "number" || !Number.isSafeInteger(i) || i < 0) && H(n, "expected a non-negative safe integer"), i;
}
function hm(i, n) {
  const l = dn(i, n);
  return l === 0 && H(n, "expected a positive integer"), l;
}
function jo(i, n) {
  const l = hm(i, n);
  return Number.isInteger(Math.log2(l)) || H(n, "expected a positive power of two"), l;
}
function mm(i, n) {
  return typeof i != "boolean" && H(n, "expected a boolean"), i;
}
function gt(i, n, l) {
  return l.includes(i) || H(n, `expected one of ${l.map(String).join(", ")}`), i;
}
function H(i, n) {
  throw fa(i, n);
}
const k3 = 0xcbf29ce484222325n, G3 = 0x100000001b3n, V3 = 0xffffffffffffffffn;
function B3(i) {
  let n = k3;
  for (let l = 0; l < i.length; l++) {
    const s = i.charCodeAt(l);
    n = K0(n, s & 255), n = K0(n, s >>> 8);
  }
  return `fnv1a64-utf16le-v1:${n.toString(16).padStart(16, "0")}`;
}
function K0(i, n) {
  return (i ^ BigInt(n)) * G3 & V3;
}
const Q0 = /* @__PURE__ */ new WeakMap();
function q3(i) {
  if (typeof i == "string")
    throw m0();
  if (typeof i != "object" || i === null || Array.isArray(i))
    throw fa("shader", "expected a prepared ShaderSource object");
  let n = Q0.get(i);
  if (n != null && n.snapshot)
    return n.snapshot;
  const l = gw(i), s = H3(i, "version");
  if (s === 1)
    throw m0();
  if (typeof s == "number" && Number.isInteger(s) && s !== 2)
    throw sE(s, j3(i, "producer"));
  if (s !== 2)
    throw fa("version", "expected integer artifact version 2");
  const [c, f] = b3(i);
  if (!/^fnv1a64-utf16le-v1:[0-9a-f]{16}$/.test(c.sourceChecksum))
    throw fa("sourceChecksum", "expected fnv1a64-utf16le-v1 followed by 16 lowercase hexadecimal digits");
  if ((n == null ? void 0 : n.wgsl) !== c.wgsl && Q0.set(i, n = { wgsl: c.wgsl, checksum: B3(c.wgsl) }), c.sourceChecksum !== n.checksum)
    throw fa("sourceChecksum", "checksum does not match wgsl");
  const d = Sw({
    wgsl: c.wgsl,
    reflection: c.reflection,
    ...c.functionExports !== void 0 ? { functionExports: c.functionExports } : {}
  });
  return l && f && (n.snapshot = d), d;
}
function H3(i, n) {
  let l;
  try {
    l = Object.getOwnPropertyDescriptor(i, n);
  } catch {
    throw fa(n, "could not read its own property descriptor");
  }
  if (!l)
    throw fa(n, "missing required own data property");
  if (!("value" in l))
    throw fa(n, "accessor properties are not allowed");
  return l.value;
}
function j3(i, n) {
  let l;
  try {
    l = Object.getOwnPropertyDescriptor(i, n);
  } catch {
    return;
  }
  return l && "value" in l && typeof l.value == "string" && l.value.length > 0 ? l.value : void 0;
}
function Sw(i) {
  if (typeof i != "object" || i === null || Object.isFrozen(i))
    return i;
  for (const n of Object.values(i))
    Sw(n);
  return Object.freeze(i);
}
let Y3 = 1;
const Ch = /* @__PURE__ */ new WeakMap(), Jr = Symbol("no cleanup failure");
var Za, je, _w, xw, Dh, Uh, $h, Ew, Tw, zw, Aw, Lh;
class F3 {
  constructor(n, l, s, c = Fb(), f, d = xh(n), m = uw(n), v = ow(n), w, b, y) {
    ne(this, je);
    q(this, "label");
    ne(this, Za, /* @__PURE__ */ new Map());
    Ze(n, "Draw.constructor"), this.label = s.label ?? "draw";
    const x = Y3++, O = l.reflection, D = iz(this.label, s.entry), j = (y == null ? void 0 : y.entry) ?? G0(this.label, O.entryPoints, "vertex", D.vertex, "draw"), G = G0(this.label, O.entryPoints, "fragment", D.fragment, "draw"), X = az(j, G), P = [j, G].filter((g) => !!g), de = mT(O.bindings, P);
    X3(n, this.label, O.bindings, P, de);
    const ue = s.geometry, Ee = j ? Uo(j, "inputs", this.label) : [], Me = ue && Ao in ue ? ue[Ao](Ee, `${this.label}.geometry`) : ue == null ? void 0 : ue.vertexBufferLayouts, se = new Map(pT(n, this.label, O, de)), pe = v.get(se), tt = m.get(l.wgsl, `${this.label}.shader`), ot = y ? m.get(y.source, `${this.label}.fullscreen.shader`) : tt, nt = xz(), Je = { label: this.label, recordedIn: nt }, it = J3(this.label, s), Vt = ez(this.label, s, it), Ge = rz(n, this.label, s), Q = cz(n, this.label, s), le = mz(this.label, s), re = yz(this.label, s), _e = LT(this.label, s.constants, O.overrides, "draw"), ye = this.label, yt = bT({
      device: n,
      label: this.label,
      reflection: O,
      bindGroupLayouts: se,
      cache: c,
      disposedError: (g) => Db(ye, g)
    }), { set: vt, ...Ot } = s;
    Ch.set(this, { id: x, device: n, opts: Ot, vertexBufferLayouts: Me, cache: c, defaultTarget: f, reflection: O, visibility: de, vertexEntry: (j == null ? void 0 : j.name) ?? "vs_main", fragmentEntry: (G == null ? void 0 : G.name) ?? "fs_main", entryKey: X, setCore: yt, bindGroupLayouts: se, pipelineLayout: pe, vertexShaderModule: ot, fragmentShaderModule: tt, pipelineStore: d, pipelineLayouts: v, errorSink: w, trackSettled: b, resolvedPipelineKeys: /* @__PURE__ */ new Set(), pipelineKeys: !Me || Ao in ue ? /* @__PURE__ */ new WeakMap() : void 0, pipelineKeyDerivations: 0, lifecycle: Je, ...it, ...Vt, ...Ge, ...Q, ...le, ...re, ..._e }), vt && this.set(vt);
    for (const g of s.targets ?? [])
      this.compileSync(g);
  }
  get gpu() {
    const n = pt(this, "gpu");
    for (const l of n.resolvedPipelineKeys) {
      const s = n.pipelineStore.getReady(l);
      if (s)
        return s;
    }
  }
  get targets() {
    return pt(this, "targets").opts.targets;
  }
  dispose() {
    const n = Dw(this);
    if ("disposed" in n)
      return;
    Ch.set(this, { disposed: !0, label: this.label });
    let l = Jr;
    try {
      n.lifecycle.recordedIn.markStale({ kind: "draw-disposed", drawLabel: n.lifecycle.label });
    } catch (s) {
      l = s;
    }
    T(this, Za).clear();
    try {
      n.setCore.dispose();
    } catch (s) {
      l === Jr && (l = s);
    }
    if (l !== Jr)
      throw l;
  }
  assertUsable(n) {
    pt(this, n);
  }
  /**
   * Frame drawable protocol: a `Frame` encodes through this instead of importing draw.ts, so a
   * program that never draws never pulls this module. The instance is its own protocol object —
   * `encode`, `label` and the depth/stencil metadata below are exactly what a pass needs.
   */
  get [Ho]() {
    return pt(this, "drawable"), this;
  }
  /** @internal Frame drawable protocol; see {@link drawWritesDepth}. */
  writesDepth() {
    return wz(this);
  }
  /** @internal Frame drawable protocol; see {@link drawStencilWritingOps}. */
  stencilWritingOps() {
    return Sz(this);
  }
  set(n) {
    const l = pt(this, "set");
    Ze(l.device, `${this.label}.set`);
    for (const s of l.setCore.set(n))
      l.lifecycle.recordedIn.markStale({ kind: "binding-identity", drawLabel: l.lifecycle.label, ...s });
    return this;
  }
  group(n, l) {
    const s = pt(this, "group");
    Ze(s.device, `${this.label}.group`);
    const c = T(this, Za).get(n) ?? this.layout(n), f = s.setCore.claimGroup(n, l, c);
    return s.lifecycle.recordedIn.markStale({ kind: "group-claim", drawLabel: s.lifecycle.label, group: n, previousIdentity: f, newIdentity: `claimed-group:${n}` }), this;
  }
  layout(n, l = {}) {
    const s = pt(this, "layout");
    return Ze(s.device, `${this.label}.layout`), l.dynamicOffsets ? Y(this, je, _w).call(this, n) : s.setCore.layout(n);
  }
  /**
   * Encodes and submits this draw as a one-shot render pass.
   *
   * Raw claimed-bind-group validation failures are delivered asynchronously via
   * `gpu.onError` as `VGPU-R4-GROUP-VALIDATION`.
   */
  draw(n = {}) {
    var x, O, D, j;
    const l = pt(this, "draw");
    Ze(l.device, `${this.label}.draw`);
    const s = ws(n) ? { target: n } : n, c = pt(this, "draw"), f = s.target ?? c.defaultTarget;
    if (!f)
      throw ph(`${this.label}.draw`);
    Az(f, `${this.label}.draw`), c.setCore.preflight();
    const d = c.device.gpu.createCommandEncoder(), m = d.beginRenderPass(f.renderPassDescriptor()), v = [];
    try {
      this.encode(m, f, s, (G) => v.push(G));
    } catch (G) {
      cn(v), Kb(c.device);
      try {
        m.end();
      } catch {
      }
      throw G;
    }
    Zb(c.device, m, v, (x = v[0]) == null ? void 0 : x.context);
    let w;
    const b = (O = v[0]) == null ? void 0 : O.context;
    b && ys(c.device, b);
    try {
      w = d.finish();
    } catch (G) {
      const X = b ? Mn(c.device) : void 0;
      cn(v), X && cn([X]);
      const P = (X == null ? void 0 : X.context) ?? b;
      if (P) {
        rb(c, P.label, P.group, G);
        return;
      }
      throw G;
    }
    if (b) {
      const G = Mn(c.device);
      G && (v[0] = v[0] ? Lo(G, v[0]) : G);
    }
    const y = (D = v[0]) == null ? void 0 : D.context;
    y && ys(c.device, y);
    try {
      c.device.gpu.queue.submit([w]);
    } catch (G) {
      const X = y ? Mn(c.device) : void 0;
      cn(v), X && cn([X]);
      const P = (X == null ? void 0 : X.context) ?? y;
      if (P) {
        rb(c, P.label, P.group, G);
        return;
      }
      throw G;
    }
    if (y) {
      const G = Mn(c.device);
      G && (v[0] = v[0] ? Lo(G, v[0]) : G);
    }
    if (v.length) {
      const G = Qb(c.device, v, { errorSink: c.errorSink });
      (j = c.trackSettled) == null || j.call(c, G);
    }
  }
  encode(n, l, s = {}, c, f) {
    const d = pt(this, "encode");
    Ze(d.device, `${this.label}.encode`), d.setCore.preflight();
    const m = this.pipelineFor(l);
    if (m) {
      n.setPipeline(m), d.blendConstant && n.setBlendConstant(d.blendConstant), d.stencilRef !== void 0 && n.setStencilReference(d.stencilRef);
      for (const v of d.setCore.bindGroups(f))
        Y(this, je, xw).call(this, d, n, v, s, c);
      Y(this, je, zw).call(this, d, n, s);
    }
  }
  compile(n) {
    return Y(this, je, Dh).call(this, "compile", n, () => this);
  }
  compileSync(n) {
    return Y(this, je, Uh).call(this, "compileSync", n, !0), this;
  }
  pipelineFor(n) {
    return Y(this, je, Uh).call(this, "pipelineFor", n);
  }
  pipelineForAsync(n) {
    return Y(this, je, Dh).call(this, "pipelineForAsync", n, (l) => l);
  }
}
Za = new WeakMap(), je = new WeakSet(), _w = function(n) {
  const l = pt(this);
  l.setCore.layout(n);
  const s = T(this, Za).get(n);
  if (s)
    return s;
  const c = Tz(this, n), f = nw(l.device, `${this.label}.group${n}.dynamic.bgl`, c);
  return T(this, Za).set(n, f), l.bindGroupLayouts.set(n, f), l.setCore.refreshLayouts(), l.pipelineLayout = l.pipelineLayouts.get(l.bindGroupLayouts), f;
}, xw = function(n, l, s, c, f) {
  const d = Ez(c.offsets, s.group, s.offsets);
  if (!s.claimValidation || !f) {
    l.setBindGroup(s.group, s.bindGroup, d);
    return;
  }
  ys(n.device, s.claimValidation);
  try {
    l.setBindGroup(s.group, s.bindGroup, d);
  } catch (v) {
    throw NE(n.device), ol(s.claimValidation.label, s.claimValidation.group, v);
  }
  const m = Mn(n.device);
  m && f(m);
}, Dh = function(n, l, s) {
  const c = pt(this, n);
  Ze(c.device, `${this.label}.${n}`);
  const { key: f, signature: d, signatureKey: m } = Y(this, je, $h).call(this, c, l, n);
  return c.pipelineStore.getAsync(f, () => c.device.gpu.createRenderPipelineAsync(Y(this, je, Lh).call(this, c, d)), { where: `${this.label}.${n}`, signature: m, dependencies: W0(c) }).then((w) => {
    const b = pt(this, n);
    return Ze(b.device, `${this.label}.${n}`), b.resolvedPipelineKeys.add(f), s(w);
  }, (w) => {
    throw pt(this, n), w;
  });
}, Uh = function(n, l, s) {
  const c = pt(this, n);
  Ze(c.device, `${this.label}.${n}`);
  const { key: f, create: d, ctx: m } = Y(this, je, $h).call(this, c, l, n), v = c.pipelineStore.getSync(f, d, s ? { ...m, where: `${this.label}.${n}`, retry: s } : m);
  return v && c.resolvedPipelineKeys.add(f), v;
}, $h = function(n, l, s) {
  var b, y;
  const c = l ?? n.defaultTarget, f = n.opts.geometry, d = c && ((b = n.pipelineKeys) == null ? void 0 : b.get(c));
  if (d && d.pipelineLayout === n.pipelineLayout && d.topology === (f == null ? void 0 : f.topology) && d.stripIndexFormat === Oo(f) && Z3(c, d.signature))
    return d;
  n.pipelineKeyDerivations++;
  const m = Y(this, je, Ew).call(this, n, l, `${this.label}.${s}`), v = sw(m), w = {
    signature: m,
    signatureKey: v,
    key: Y(this, je, Tw).call(this, n, m),
    pipelineLayout: n.pipelineLayout,
    topology: f == null ? void 0 : f.topology,
    stripIndexFormat: Oo(f),
    create: () => n.device.gpu.createRenderPipeline(Y(this, je, Lh).call(this, n, m)),
    ctx: { where: `${this.label}.pipelineFor`, signature: v, dependencies: W0(n) }
  };
  return (y = n.pipelineKeys) == null || y.set(c, w), w;
}, Ew = function(n, l, s) {
  var d;
  const c = l ?? n.defaultTarget;
  if (!c)
    throw ph(s);
  const f = DT(c);
  if (UT(f, s), n.colorStates && n.colorStates.length !== f.colors.length)
    throw mh(this.label, `expected one entry per color attachment; colors has ${n.colorStates.length}, but the target signature has ${f.colors.length}.`, s);
  if ((d = n.multisampleState) != null && d.alphaToCoverageEnabled && (f.sampleCount ?? 1) <= 1)
    throw zo(this.label, `alphaToCoverage requires a multisampled target, but the target signature has sampleCount ${f.sampleCount ?? 1}; create the target with msaa: true.`, s);
  if ((n.stencilState || n.stencilRef !== void 0) && !bs(f.depth))
    throw Kr(this.label, `stencil requires a depth format with a stencil aspect, but the target signature has ${f.depth ? `"${f.depth}"` : "no depth"}; create the target with depth: "depth24plus-stencil8".`, s);
  return f;
}, Tw = function(n, l) {
  const s = n.opts.geometry;
  return $T({ vertexModule: n.vertexShaderModule, fragmentModule: n.fragmentShaderModule, pipelineLayout: n.pipelineLayout, vertexBufferLayouts: n.vertexBufferLayouts, signature: l, fragmentKey: n.fragmentKey, topology: s == null ? void 0 : s.topology, stripIndexFormat: Oo(s), cullMode: n.cullMode, frontFace: n.frontFace, unclippedDepth: n.unclippedDepth, depthKey: n.depthKey, stencilKey: n.stencilKey, multisampleKey: n.multisampleKey, constantsKey: n.constantsKey, entryKey: n.entryKey });
}, zw = function(n, l, s) {
  var d;
  const c = n.opts.geometry;
  if ((d = vE(c)) == null || d[Hb](`${this.label}.geometry`), c != null && c.vertexBuffers && c.vertexBuffers.forEach((m, v) => l.setVertexBuffer(v, m)), s.indirect !== void 0)
    return Y(this, je, Aw).call(this, l, c, s);
  const f = Q3(this.label, c, n.opts, s);
  if (!(c != null && c.indexBuffer))
    return l.draw(f.vertexCount, f.instanceCount, f.firstVertex, f.firstInstance);
  l.setIndexBuffer(c.indexBuffer, c.indexFormat ?? "uint32"), l.drawIndexed(f.indexCount, f.instanceCount, f.firstIndex, f.baseVertex, f.firstInstance);
}, /**
 * The GPU reads the draw arguments from the buffer, so per-call counts alongside indirect are dead options and throw.
 * A non-zero firstInstance in the buffered arguments cannot be validated on the CPU; per WebGPU, it "must be 0,
 * unless the 'indirect-first-instance' feature is enabled", otherwise the indirect call "will be treated as a no-op".
 */
Aw = function(n, l, s) {
  const c = `${this.label}.draw`, f = I3.find((w) => s[w] !== void 0);
  if (f !== void 0)
    throw Xr(this.label, `indirect cannot be combined with ${f} in the same call; the GPU reads the draw arguments from the buffer, so the CPU-side value would be ignored.`, c);
  const d = !!(l != null && l.indexBuffer), { buffer: m, offset: v } = u3(this.label, c, s.indirect, d ? "drawIndexedIndirect" : "drawIndirect");
  if (!d)
    return n.drawIndirect(m, v);
  n.setIndexBuffer(l.indexBuffer, l.indexFormat ?? "uint32"), n.drawIndexedIndirect(m, v);
}, Lh = function(n, l) {
  return {
    label: `${this.label}.pipeline`,
    layout: n.pipelineLayout,
    vertex: { module: n.vertexShaderModule, entryPoint: n.vertexEntry, buffers: [...n.vertexBufferLayouts ?? []], ...n.vertexShaderModule === n.fragmentShaderModule && n.constants ? { constants: n.constants } : {} },
    fragment: { module: n.fragmentShaderModule, entryPoint: n.fragmentEntry, targets: K3(l, n), ...n.constants ? { constants: n.constants } : {} },
    primitive: P3(n.opts.geometry, n.cullMode, n.frontFace, n.unclippedDepth),
    depthStencil: oz(l, n),
    multisample: gz(l, n)
  };
};
function X3(i, n, l, s, c) {
  const f = i.limits;
  for (const [d, m, v] of [["vertex", 1, "maxStorageBuffersInVertexStage"], ["fragment", 2, "maxStorageBuffersInFragmentStage"]]) {
    const w = s.find((x) => x.stage === d);
    if (!w)
      continue;
    const b = l.filter((x) => {
      var O;
      return ((O = x.bindingLayout) == null ? void 0 : O.kind) === "buffer" && x.bindingLayout.buffer.type !== "uniform" && c(x) & m;
    }), y = f[v] ?? f.maxStorageBuffersPerShaderStage;
    if (y !== void 0 && b.length > y)
      throw Cx(n, d, w.name, b.length, y, b);
  }
}
const I3 = ["vertices", "indices", "instances", "firstVertex", "firstIndex", "baseVertex", "firstInstance"];
function K3(i, n) {
  return i.colors.map((l, s) => {
    var v;
    const c = (v = n.colorStates) == null ? void 0 : v[s], f = (c == null ? void 0 : c.blendState) ?? n.blendState, d = (c == null ? void 0 : c.writeMask) ?? n.writeMask, m = { format: l };
    return f && (m.blend = f), d !== void 0 && (m.writeMask = d), m;
  });
}
function Q3(i, n, l, s) {
  ta(i, "DrawOptions.instances", l.instances), ta(i, "DrawOptions.vertices", l.vertices), ta(i, "DrawOptions.firstInstance", l.firstInstance), ta(i, "DrawCallOptions.instances", s.instances), ea(i, "DrawCallOptions.vertices", s.vertices), ea(i, "DrawCallOptions.indices", s.indices), ea(i, "DrawCallOptions.firstVertex", s.firstVertex), ea(i, "DrawCallOptions.firstIndex", s.firstIndex), ea(i, "DrawCallOptions.baseVertex", s.baseVertex), ta(i, "DrawCallOptions.firstInstance", s.firstInstance), ta(i, "GeometryLike.vertexCount", n == null ? void 0 : n.vertexCount), ta(i, "GeometryLike.indexCount", n == null ? void 0 : n.indexCount), ta(i, "GeometryLike.instanceCount", n == null ? void 0 : n.instanceCount), ea(i, "GeometryLike.firstVertex", n == null ? void 0 : n.firstVertex), ea(i, "GeometryLike.firstIndex", n == null ? void 0 : n.firstIndex), ea(i, "GeometryLike.baseVertex", n == null ? void 0 : n.baseVertex);
  const c = !!(n != null && n.indexBuffer), d = (n == null ? void 0 : n.geometry) ?? (n && Ao in n ? n : void 0), m = s.firstVertex ?? (n == null ? void 0 : n.firstVertex) ?? 0, v = s.vertices ?? (n == null ? void 0 : n.vertexCount) ?? l.vertices ?? 3, w = s.firstIndex ?? (n == null ? void 0 : n.firstIndex) ?? 0, b = s.indices ?? (n == null ? void 0 : n.indexCount) ?? 0, y = s.baseVertex ?? (n == null ? void 0 : n.baseVertex) ?? 0;
  if (c)
    Z0(i, "index", w, b, d == null ? void 0 : d.indexCount);
  else if (s.indices !== void 0 || s.firstIndex !== void 0 || s.baseVertex !== void 0)
    throw Zh(`${i}.draw`, "Index range needs an indexed geometry.");
  return c || Z0(i, "vertex", m, v, d == null ? void 0 : d.vertexCount), {
    instanceCount: s.instances ?? l.instances ?? (n == null ? void 0 : n.instanceCount) ?? 1,
    firstInstance: s.firstInstance ?? l.firstInstance ?? 0,
    vertexCount: v,
    firstVertex: m,
    indexCount: b,
    firstIndex: w,
    baseVertex: y
  };
}
function Z3(i, n) {
  var d, m;
  const l = qb(i), s = l ?? i, c = !l && ws(i), f = s.colors;
  if (!Array.isArray(f) || f.length !== n.colors.length)
    return !1;
  for (let v = 0; v < f.length; v++)
    if ((c ? (d = f[v]) == null ? void 0 : d.format : f[v]) !== n.colors[v])
      return !1;
  return (c ? (m = s.depth) == null ? void 0 : m.format : s.depth) === n.depth && (c ? s.sampleCount : s.sampleCount ?? 1) === n.sampleCount;
}
function Oo(i) {
  const n = (i == null ? void 0 : i.topology) ?? "triangle-list";
  return (i == null ? void 0 : i.stripIndexFormat) ?? (n.endsWith("strip") ? i == null ? void 0 : i.indexFormat : void 0);
}
function P3(i, n, l, s) {
  const c = (i == null ? void 0 : i.topology) ?? "triangle-list", f = Oo(i), d = f ? { topology: c, stripIndexFormat: f } : { topology: c };
  return n !== void 0 && (d.cullMode = n), l !== void 0 && (d.frontFace = l), s && (d.unclippedDepth = !0), d;
}
function Z0(i, n, l, s, c) {
  if (!(c === void 0 || l + s <= c))
    throw Zh(`${i}.draw`, `${n} range [${l}, ${l + s}) exceeds parent geometry ${n} count ${c}.`);
}
function ea(i, n, l) {
  if (!(l === void 0 || Number.isInteger(l) && l >= 0))
    throw Zh(`${i}.draw`, `${n} must be an integer >= 0; received ${String(l)}.`);
}
function ta(i, n, l) {
  if (l !== void 0 && !(Number.isInteger(l) && l >= 0))
    throw new I({
      code: "VGPU-R1-DRAW-COUNT",
      message: `${n} of '${i}' must be an integer >= 0; received ${String(l)}. Use 0 only when you want to issue a valid draw with no vertices/instances.`,
      where: `${i}.draw`
    });
}
function J3(i, n) {
  const l = n.blend === void 0 ? void 0 : Mw(i, n.blend), s = n.writeMask === void 0 ? void 0 : Rw(i, n.writeMask), c = n.colors === void 0 ? void 0 : W3(i, n.colors), f = c ? `${ab(l, s)}@${c.map(bz).join("@")}` : l || s !== void 0 ? ab(l, s) : void 0;
  return { blendState: l, writeMask: s, colorStates: c, fragmentKey: f };
}
function W3(i, n) {
  if (!Array.isArray(n))
    throw mh(i, `colors must be an array; received ${Ie(n)}.`);
  return n.map((l, s) => {
    if (l == null)
      return null;
    if (typeof l != "object" || Array.isArray(l))
      throw mh(i, `colors[${s}] must be null or { blend?, writeMask? }; received ${Ie(l)}.`);
    const c = l.blend === void 0 ? void 0 : Mw(`${i}.colors[${s}]`, l.blend), f = l.writeMask === void 0 ? void 0 : Rw(`${i}.colors[${s}]`, l.writeMask);
    return !c && f === void 0 ? null : { blendState: c, writeMask: f };
  });
}
function Mw(i, n) {
  if (n === "alpha")
    return _o({ src: "src-alpha", dst: "one-minus-src-alpha" }, { src: "one", dst: "one-minus-src-alpha" });
  if (n === "premultiplied")
    return _o({ src: "one", dst: "one-minus-src-alpha" }, { src: "one", dst: "one-minus-src-alpha" });
  if (n === "additive")
    return _o({ src: "one", dst: "one" }, { src: "one", dst: "one" });
  if (typeof n != "object" || n === null || !P0(n.color))
    throw s0(i, n);
  const l = n.color, s = n.alpha;
  if (s !== void 0 && !P0(s))
    throw s0(i, n);
  return _o(l, s ?? l);
}
function P0(i) {
  return typeof i == "object" && i !== null && typeof i.src == "string" && typeof i.dst == "string";
}
function _o(i, n) {
  return { color: J0(i), alpha: J0(n) };
}
function J0(i) {
  return { srcFactor: i.src, dstFactor: i.dst, operation: i.op ?? "add" };
}
function ez(i, n, l) {
  if (n.blendConstant === void 0)
    return {};
  const s = n.blendConstant;
  if (!Array.isArray(s) || s.length !== 4 || s.some((c) => typeof c != "number" || !Number.isFinite(c)))
    throw u0(i, `received ${Ie(s)}; expected [r, g, b, a] finite numbers.`);
  if (!tz(l).some((c) => c && nz(c)))
    throw u0(i, `no color target's effective blend uses a "constant"/"one-minus-constant" factor (colors[i].blend replaces the top-level blend for that target), so blendConstant would have no effect.`);
  return { blendConstant: { r: s[0], g: s[1], b: s[2], a: s[3] } };
}
function tz(i) {
  return i.colorStates ? i.colorStates.map((n) => (n == null ? void 0 : n.blendState) ?? i.blendState) : [i.blendState];
}
function nz(i) {
  return [i.color.srcFactor, i.color.dstFactor, i.alpha.srcFactor, i.alpha.dstFactor].some((n) => n === "constant" || n === "one-minus-constant");
}
function iz(i, n) {
  if (n === void 0)
    return {};
  if (typeof n != "object" || n === null || Array.isArray(n))
    throw ps(i, `received ${Ie(n)}; expected { vertex?, fragment? } entry point names.`);
  return n;
}
function az(i, n) {
  return `en~${(i == null ? void 0 : i.name) ?? ""}~${(n == null ? void 0 : n.name) ?? ""}`;
}
function W0(i) {
  return i.vertexShaderModule === i.fragmentShaderModule ? [i.vertexShaderModule, i.pipelineLayout] : [i.vertexShaderModule, i.fragmentShaderModule, i.pipelineLayout];
}
function rz(i, n, l) {
  const s = l.cull === void 0 ? void 0 : sz(n, l.cull), c = l.frontFace === void 0 ? void 0 : uz(n, l.frontFace), f = l.unclippedDepth === void 0 ? void 0 : lz(i, n, l.unclippedDepth);
  return { cullMode: s, frontFace: c, unclippedDepth: f };
}
function lz(i, n, l) {
  if (typeof l != "boolean")
    throw c0(n, `received ${Ie(l)}; expected a boolean.`);
  if (l) {
    if (!i.features.has("depth-clip-control"))
      throw c0(n, 'the device lacks the "depth-clip-control" feature; request it at init: init({ requiredFeatures: ["depth-clip-control"] }) on an adapter that supports it.');
    return !0;
  }
}
function sz(i, n) {
  if (n === "none" || n === "front" || n === "back")
    return n;
  throw kx(i, n);
}
function uz(i, n) {
  if (n === "ccw" || n === "cw")
    return n;
  throw Gx(i, n);
}
const Nw = { depthWriteEnabled: !0, depthCompare: "less-equal" }, Ow = ["never", "less", "equal", "less-equal", "greater", "not-equal", "greater-equal", "always"], eb = -2147483648, tb = 2147483647;
function oz(i, n) {
  if (i.depth)
    return { format: i.depth, ...n.depthState ?? Nw, ...n.stencilState ?? {} };
}
function cz(i, n, l) {
  var c;
  if (l.depth === void 0)
    return {};
  const s = fz(i, n, l.depth, ((c = l.geometry) == null ? void 0 : c.topology) ?? "triangle-list");
  return { depthState: s, depthKey: dz(s) };
}
function fz(i, n, l, s) {
  if (l === !1)
    return { depthWriteEnabled: !1, depthCompare: "always" };
  if (typeof l != "object" || l === null)
    throw wi(n, `received ${Ie(l)}.`);
  if (l.write !== void 0 && typeof l.write != "boolean")
    throw wi(n, `write must be a boolean; received ${Ie(l.write)}.`);
  if (l.compare !== void 0 && !Ow.includes(l.compare))
    throw wi(n, `compare must be a GPUCompareFunction; received ${Ie(l.compare)}.`);
  if (l.bias !== void 0 && !Number.isInteger(l.bias))
    throw wi(n, `bias must be an integer (WebGPU depthBias is i32); received ${Ie(l.bias)}.`);
  if (l.bias !== void 0 && (l.bias < eb || l.bias > tb))
    throw wi(n, `bias must fit in the i32 range [${eb}, ${tb}] (WebGPU depthBias is i32); received ${Ie(l.bias)}.`);
  if (l.biasSlopeScale !== void 0 && !Number.isFinite(l.biasSlopeScale))
    throw wi(n, `biasSlopeScale must be a finite number; received ${Ie(l.biasSlopeScale)}.`);
  if (l.biasClamp !== void 0 && !Number.isFinite(l.biasClamp))
    throw wi(n, `biasClamp must be a finite number; received ${Ie(l.biasClamp)}.`);
  const c = l.bias ?? 0, f = l.biasSlopeScale ?? 0, d = l.biasClamp ?? 0;
  if ((c !== 0 || f !== 0 || d !== 0) && !s.startsWith("triangle"))
    throw wi(n, `bias, biasSlopeScale, and biasClamp must be 0 for "${s}" topology.`);
  if (d !== 0 && i.isCompatibilityMode)
    throw wi(n, `biasClamp must be 0 on a compatibility-mode device; received ${Ie(l.biasClamp)}.`);
  return {
    depthWriteEnabled: l.write ?? !0,
    depthCompare: l.compare ?? "less-equal",
    ...c !== 0 ? { depthBias: c } : {},
    ...f !== 0 ? { depthBiasSlopeScale: f } : {},
    ...d !== 0 ? { depthBiasClamp: d } : {}
  };
}
function dz(i) {
  return `${i.depthWriteEnabled ? 1 : 0}~${i.depthCompare}~${i.depthBias ?? 0}~${i.depthBiasSlopeScale ?? 0}~${i.depthBiasClamp ?? 0}`;
}
const hz = ["keep", "zero", "replace", "invert", "increment-clamp", "decrement-clamp", "increment-wrap", "decrement-wrap"];
function mz(i, n) {
  if (n.stencil === void 0)
    return {};
  const l = n.stencil;
  if (typeof l != "object" || l === null || Array.isArray(l))
    throw Kr(i, `received ${Ie(l)}; expected { front?, back?, readMask?, writeMask?, ref? }.`);
  const s = l.front === void 0 ? void 0 : nb(i, "front", l.front), c = l.back === void 0 ? void 0 : nb(i, "back", l.back);
  lh(i, "readMask", l.readMask), lh(i, "writeMask", l.writeMask), lh(i, "ref", l.ref);
  const f = {
    ...s ? { stencilFront: s } : {},
    // Omitted back mirrors the normalized front so both faces behave the same; with neither given, both keep the WebGPU defaults.
    ...c ?? s ? { stencilBack: c ?? { ...s } } : {},
    ...l.readMask !== void 0 ? { stencilReadMask: l.readMask } : {},
    ...l.writeMask !== void 0 ? { stencilWriteMask: l.writeMask } : {}
  }, d = f.stencilFront !== void 0 || f.stencilBack !== void 0 || f.stencilReadMask !== void 0 || f.stencilWriteMask !== void 0;
  return !d && l.ref === void 0 ? {} : {
    ...d ? { stencilState: f, stencilKey: pz(f) } : {},
    // The reference is encoder state (setStencilReference), not pipeline state; it stays out of the pipeline key.
    ...l.ref !== void 0 ? { stencilRef: l.ref } : {}
  };
}
function nb(i, n, l) {
  if (typeof l != "object" || l === null || Array.isArray(l))
    throw Kr(i, `${n} must be a { compare?, fail?, depthFail?, pass? } object; received ${Ie(l)}.`);
  if (l.compare !== void 0 && !Ow.includes(l.compare))
    throw Kr(i, `${n}.compare must be a GPUCompareFunction; received ${Ie(l.compare)}.`);
  for (const [s, c] of [["fail", l.fail], ["depthFail", l.depthFail], ["pass", l.pass]])
    if (c !== void 0 && !hz.includes(c))
      throw Kr(i, `${n}.${s} must be a GPUStencilOperation; received ${Ie(c)}.`);
  return { compare: l.compare ?? "always", failOp: l.fail ?? "keep", depthFailOp: l.depthFail ?? "keep", passOp: l.pass ?? "keep" };
}
function lh(i, n, l) {
  if (l !== void 0 && (typeof l != "number" || !Number.isInteger(l) || l < 0 || l > 4294967295))
    throw Kr(i, `${n} must be an integer in [0, 0xFFFFFFFF] (WebGPU GPUStencilValue is u32); received ${Ie(l)}.`);
}
function pz(i) {
  return `st~${ib(i.stencilFront)}~${ib(i.stencilBack)}~${i.stencilReadMask ?? 4294967295}~${i.stencilWriteMask ?? 4294967295}`;
}
function ib(i) {
  return i ? `${i.compare},${i.failOp},${i.depthFailOp},${i.passOp}` : "default";
}
function gz(i, n) {
  return { count: i.sampleCount ?? 1, ...n.multisampleState ?? {} };
}
function yz(i, n) {
  if (n.multisample === void 0)
    return {};
  const l = n.multisample;
  if (typeof l != "object" || l === null || Array.isArray(l))
    throw zo(i, `received ${Ie(l)}; expected { alphaToCoverage?, mask? }.`);
  if (l.alphaToCoverage !== void 0 && typeof l.alphaToCoverage != "boolean")
    throw zo(i, `alphaToCoverage must be a boolean; received ${Ie(l.alphaToCoverage)}.`);
  if (l.mask !== void 0 && (typeof l.mask != "number" || !Number.isInteger(l.mask) || l.mask < 0 || l.mask > 4294967295))
    throw zo(i, `mask must be an integer in [0, 0xFFFFFFFF] (WebGPU GPUSampleMask is u32); received ${Ie(l.mask)}.`);
  const s = {
    ...l.alphaToCoverage !== void 0 ? { alphaToCoverageEnabled: l.alphaToCoverage } : {},
    ...l.mask !== void 0 ? { mask: l.mask } : {}
  };
  return s.alphaToCoverageEnabled === void 0 && s.mask === void 0 ? {} : { multisampleState: s, multisampleKey: vz(s) };
}
function vz(i) {
  return `ms~${i.alphaToCoverageEnabled ? 1 : 0}~${i.mask ?? 4294967295}`;
}
function Rw(i, n) {
  if (!Array.isArray(n))
    throw o0(i, Ie(n));
  let l = 0;
  for (const s of n)
    if (s === "r")
      l |= 1;
    else if (s === "g")
      l |= 2;
    else if (s === "b")
      l |= 4;
    else if (s === "a")
      l |= 8;
    else
      throw o0(i, Ie(s));
  return l;
}
function ab(i, n) {
  return `${Cw(i)};${n ?? 15}`;
}
function Cw(i) {
  if (!i)
    return "none;none";
  const n = i.color, l = i.alpha;
  return `${n.srcFactor},${n.dstFactor},${n.operation};${l.srcFactor},${l.dstFactor},${l.operation}`;
}
function bz(i) {
  return i ? `${i.blendState ? Cw(i.blendState) : "inherit"};${i.writeMask ?? "inherit"}` : "inherit";
}
function Ie(i) {
  if (typeof i == "string")
    return `"${i}"`;
  try {
    return JSON.stringify(i) ?? String(i);
  } catch {
    return String(i);
  }
}
function wz(i) {
  return (pt(i, "writesDepth").depthState ?? Nw).depthWriteEnabled;
}
function Sz(i) {
  const n = pt(i, "stencilWritingOps"), l = n.stencilState;
  if (!l || l.stencilWriteMask === 0)
    return [];
  const s = n.cullMode ?? "none", c = [], f = (d, m) => {
    if (m)
      for (const [v, w] of [["fail", m.failOp], ["depthFail", m.depthFailOp], ["pass", m.passOp]])
        w !== void 0 && w !== "keep" && c.push(`${d}.${v}: "${w}"`);
  };
  return s !== "front" && f("front", l.stencilFront), s !== "back" && f("back", l.stencilBack), c;
}
function _z(i, n, l, s = {}, c, f) {
  i.encode(n, l, s, c, f);
}
function Dw(i) {
  const n = Ch.get(i);
  if (!n)
    throw new TypeError("Invalid Draw instance");
  return n;
}
function pt(i, n = "access") {
  const l = Dw(i);
  if ("disposed" in l)
    throw Db(l.label, n);
  return l;
}
function rb(i, n, l, s) {
  var f;
  const c = (async () => {
    await Ko(i.device), Ze(i.device, `${n}.validation`);
    const d = ol(n, l, s);
    i.errorSink ? await i.errorSink(d) : console.error(d);
  })();
  return (f = i.trackSettled) == null || f.call(i, c), c;
}
function xz() {
  const i = /* @__PURE__ */ new Set(), n = /* @__PURE__ */ new WeakMap();
  let l;
  function s(f = 16) {
    for (let d = 0; d < f; d += 1) {
      l ?? (l = i.values());
      let m = l.next();
      if (m.done && (l = i.values(), m = l.next(), m.done))
        return;
      m.value.deref() || i.delete(m.value);
    }
  }
  function c() {
    const f = [];
    for (const d of i) {
      const m = d.deref();
      m ? f.push(m) : i.delete(d);
    }
    return l = void 0, f;
  }
  return {
    add(f) {
      if (s(), n.has(f))
        return;
      const d = new WeakRef(f);
      n.set(f, d), i.add(d);
    },
    delete(f) {
      const d = n.get(f);
      d && i.delete(d), n.delete(f);
    },
    list: c,
    markStale(f) {
      let d = Jr;
      for (const m of c())
        try {
          m.markStale(f);
        } catch (v) {
          d === Jr && (d = v);
        }
      if (d !== Jr)
        throw d;
    }
  };
}
function Ez(i, n, l) {
  return i ? Array.isArray(i) ? i : i[n] ?? l : l;
}
function Tz(i, n) {
  const l = pt(i);
  return tw(l.reflection.bindings, n, l.visibility).map(zz);
}
function zz(i) {
  return i.buffer ? { ...i, buffer: { ...i.buffer, hasDynamicOffset: !0 } } : i;
}
function Az(i, n) {
  if (zh(i) && !PT())
    throw $b(n);
}
const Mz = `
struct VgpuFullscreenVertexOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};
@vertex fn vgpu_fullscreen_vs(@builtin(vertex_index) vi: u32) -> VgpuFullscreenVertexOut {
  var pos = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var uv = array<vec2f, 3>(vec2f(0.0, 1.0), vec2f(2.0, 1.0), vec2f(0.0, -1.0));
  var out: VgpuFullscreenVertexOut;
  out.position = vec4f(pos[vi], 0.0, 1.0);
  out.uv = uv[vi];
  return out;
}
`, Nz = Uw({
  name: "vgpu_fullscreen_vs",
  mangledName: "vgpu_fullscreen_vs",
  stage: "vertex",
  bindings: [],
  samplingPairs: [],
  inputs: []
});
function Uw(i) {
  if (typeof i != "object" || i === null || Object.isFrozen(i))
    return i;
  for (const n of Object.values(i))
    Uw(n);
  return Object.freeze(i);
}
function sh(i, n, l = {}) {
  if ("geometry" in l)
    throw Nt("effect", "effect() never accepts vertex buffers; use draw(gpu, { shader, geometry: geometry(gpu, descriptor) }).");
  const s = Ja(i, "effect"), c = pw(s);
  return new Oz(s.device, q3(n), l, c.binds, void 0, c.pipelines, c.shaderModules, c.pipelineLayouts, (f) => s.reportError(f), (f) => {
    s.trackDelivery(f);
  });
}
const $w = /* @__PURE__ */ new WeakMap();
class Oz {
  get gpu() {
    return na(this).gpu;
  }
  dispose() {
    na(this).dispose();
  }
  constructor(n, l, s = {}, c, f, d, m, v, w, b) {
    const y = s.entry;
    if (y && typeof y == "object" && "vertex" in y)
      throw ps(s.label ?? "effect", "effect does not support vertex entry overrides.", "effect");
    const x = l.reflection.entryPoints.some((D) => D.stage === "vertex") ? void 0 : { source: Mz, entry: Nz }, O = new F3(n, l, { entry: y, set: s.set, label: s.label ?? "effect", blend: s.blend, writeMask: s.writeMask }, c, f, d, m, v, w, b, x);
    $w.set(this, O);
  }
  set(n) {
    return na(this).set(n), this;
  }
  draw(n = {}) {
    na(this).draw(n);
  }
  compile(n) {
    return na(this).compile(n).then(() => this);
  }
  compileSync(n) {
    return na(this).compileSync(n), this;
  }
  /** @internal FramePass delegates here; not part of the frozen public Effect surface. */
  encode(n, l, s = {}, c) {
    _z(na(this), n, l, s, c);
  }
  /**
   * Frame drawable protocol: an effect is encoded as its underlying draw, so it reuses that draw's
   * protocol object — same encode path, same depth/stencil metadata for read-only passes.
   */
  get [Ho]() {
    return na(this)[Ho];
  }
}
function na(i) {
  const n = $w.get(i);
  if (!n)
    throw new TypeError("Invalid Effect instance");
  return n;
}
const Rz = Ds("clock");
function Cz(i) {
  return Dz(Ja(i, "clock"));
}
function Dz(i) {
  return i.service(Rz, (n) => {
    const l = cm(n), s = (c) => {
      if (n.disposed)
        throw jb(c);
      Ze(n.device, c);
    };
    return {
      get time() {
        return s("clock.time"), l.time;
      },
      get deltaTime() {
        return s("clock.deltaTime"), l.deltaTime;
      },
      get frameCount() {
        return s("clock.frameCount"), l.frameCount;
      },
      advance(c) {
        if (s("clock.advance"), typeof c != "number" || !Number.isFinite(c) || c < 0)
          throw aE(c);
        l.advanceBy(c);
      }
    };
  });
}
const Uz = 256, $z = 16 * 1024 * 1024, vs = /* @__PURE__ */ new WeakMap(), kh = /* @__PURE__ */ new WeakSet();
let Lz = 1;
var oa, nl, Ms, pa, Lw, kw, Gw;
class kz {
  constructor(n) {
    ne(this, pa);
    q(this, "device");
    ne(this, oa, []);
    ne(this, nl, /* @__PURE__ */ new Map());
    ne(this, Ms, !1);
    this.device = n;
  }
  capture(n, l) {
    let s = T(this, nl).get(n.owner);
    return (s == null ? void 0 : s.revision) !== n.revision && (s = Y(this, pa, Lw).call(this, n), T(this, nl).set(n.owner, s)), s.page.caches.add(l), s;
  }
  flush() {
    for (const n of T(this, oa))
      this.device.gpu.queue.writeBuffer(n.buffer, 0, n.bytes.buffer, 0, Math.ceil(n.used / 4) * 4);
  }
  release() {
    if (T(this, Ms))
      return;
    ce(this, Ms, !0);
    const n = kh.has(this.device) ? void 0 : vs.get(this.device);
    for (const l of T(this, oa))
      if (n && n.pages.length < Uz && n.bytes + l.bytes.byteLength <= $z) {
        for (const s of l.caches)
          s.evictIdentity(Vw(l), l.taken);
        n.pages.push(l), n.bytes += l.bytes.byteLength;
      } else
        Bw(l);
    T(this, oa).length = 0, T(this, nl).clear();
  }
}
oa = new WeakMap(), nl = new WeakMap(), Ms = new WeakMap(), pa = new WeakSet(), Lw = function(n) {
  const l = this.device.limits.minUniformBufferOffsetAlignment || 256, s = n.bytes.byteLength;
  let c = T(this, oa).at(-1), f = Math.ceil(((c == null ? void 0 : c.used) ?? 0) / l) * l;
  (!c || f + s > c.bytes.byteLength) && (c = Y(this, pa, kw).call(this, s), T(this, oa).push(c), f = 0), c.bytes.set(n.bytes, f), c.used = f + s;
  let d = c.ranges.get(f);
  return (d == null ? void 0 : d.identity.size) !== s && (d = { resource: { buffer: c.buffer, offset: f, size: s }, identity: { kind: Jh, id: c.id, offset: f, size: s } }, c.ranges.set(f, d)), { revision: n.revision, page: c, resource: d.resource, identity: d.identity };
}, kw = function(n) {
  let l = vs.get(this.device);
  !l && !kh.has(this.device) && vs.set(this.device, l = { pages: [], bytes: 0 });
  const s = (l == null ? void 0 : l.pages.findIndex((f) => f.bytes.byteLength >= n)) ?? -1, c = s >= 0 ? l.pages.splice(s, 1)[0] : Y(this, pa, Gw).call(this, n);
  return s >= 0 && (l.bytes -= c.bytes.byteLength), c.used = 0, c.taken = AE(), c;
}, Gw = function(n) {
  const l = Math.min(this.device.limits.maxBufferSize, Math.max(65536, Math.ceil(n / 4) * 4)), s = this.device.gpu.createBuffer({ label: "vgpu.frame.uniforms", size: l, usage: 72 });
  return { id: Lz++, buffer: s, bytes: new Uint8Array(l), used: 0, taken: 0, caches: /* @__PURE__ */ new Set(), ranges: /* @__PURE__ */ new Map() };
};
function Vw(i) {
  return { kind: Jh, id: i.id };
}
function Bw(i) {
  for (const n of i.caches)
    n.evictIdentity(Vw(i));
  i.caches.clear(), i.buffer.destroy();
}
function Gz(i) {
  var n;
  kh.add(i);
  for (const l of ((n = vs.get(i)) == null ? void 0 : n.pages) ?? [])
    Bw(l);
  vs.delete(i);
}
function Vz(i, n, l = {}) {
  return qz(Ja(i, "frameLoop")).loop(n, l);
}
let qw;
const Bz = Ds("frame-runner");
function qz(i) {
  return i.service(Bz, (n) => {
    const l = cm(n);
    return n.own("service", () => Gz(n.device)), new Jz(() => {
      let s = () => {
      };
      const c = new Hz(n.device, void 0, (f) => n.reportError(f), (f) => {
        n.trackDelivery(f);
      }, () => s());
      return s = n.own("scheduler", () => c.cancel()), c;
    }, () => l.tick(), (s) => {
      const c = n.own("scheduler", () => s.stop()), f = n.stopOnLoss(() => s.stop());
      return () => {
        c(), f();
      };
    }, (s) => Ze(n.device, s));
  });
}
var _i, ut, Tn, Gn, Ns, xi, ca, Vn, ti, zn, Te, Hw, qa, Ir, Gh, Vh, Bh, qh, Ro;
class Hz {
  constructor(n, l, s, c, f) {
    ne(this, Te);
    q(this, "device");
    q(this, "defaultTarget");
    q(this, "errorSink");
    q(this, "trackSettled");
    q(this, "releaseLifecycle");
    /**
     * Resolves after submitted GPU work completes and raw claimed-bind-group
     * validation has been delivered to `gpu.onError`.
     *
     * This is a completion/timing signal only; it never rejects and is not an error
     * channel.
     */
    q(this, "done", Promise.resolve());
    ne(this, _i);
    ne(this, ut, []);
    ne(this, Tn, []);
    ne(this, Gn);
    ne(this, Ns, { capture: (n, l) => (T(this, Gn) ?? ce(this, Gn, new kz(this.device))).capture(n, l) });
    /**
     * Everything a pass of this frame attached, as opaque {@link FrameOwner}s: timers and
     * visibilities today, scene view generations later. The frame never learns what they are — it
     * only guarantees each one sees exactly one `frameSubmitted` or `frameAbandoned`.
     */
    ne(this, xi, /* @__PURE__ */ new Set());
    /**
     * Owners whose per-frame bookkeeping a failed pass invalidated: their frame is neither finalized
     * nor read back, so a throwing pass callback cannot leave a phantom result. Kept alongside the
     * live set so a later pass re-attaching the same instance in this frame stays dropped too — the
     * failed pass's span/slots are still in that instance's frame bookkeeping.
     */
    ne(this, ca, /* @__PURE__ */ new Set());
    ne(this, Vn, !1);
    ne(this, ti, !1);
    ne(this, zn, !1);
    this.device = n, this.defaultTarget = l, this.errorSink = s, this.trackSettled = c, this.releaseLifecycle = f, Ze(n, "Frame.constructor"), ce(this, _i, n.gpu.createCommandEncoder({ label: "vgpu.frame" }));
  }
  computePass(n, l) {
    Y(this, Te, Hw).call(this, "Frame.computePass");
    const s = typeof n == "function" ? n : l;
    if (typeof s != "function")
      throw new I({ code: "VGPU-COMPUTE-PASS-INVALID", message: "computePass requires a synchronous callback.", where: "Frame.computePass" });
    const c = typeof n == "function" ? "vgpu.computePass" : n.label ?? "vgpu.computePass", f = bo(this.device, T(this, Tn), `${c}.begin`, () => T(this, _i).beginComputePass({ label: c }));
    ce(this, zn, !0);
    let d = !0;
    const m = {
      dispatch: (w, b, y, x) => {
        if (!d)
          throw new I({ code: "VGPU-COMPUTE-PASS-CLOSED", message: "The compute pass callback has ended.", where: `${c}.dispatch` });
        Ze(this.device, `${c}.dispatch`);
        const O = m3(w);
        if (!O || O.device.gpu !== this.device.gpu)
          throw new I({ code: "VGPU-COMPUTE-DEVICE-MISMATCH", message: "Expected a compute pipeline created for this frame's GPU device.", where: `${c}.dispatch` });
        O.encode(f, b, y, x, T(this, Tn), T(this, Ns));
      }
    };
    let v = !1;
    try {
      const w = s(m);
      if (w && typeof w.then == "function")
        throw Promise.resolve(w).catch(() => {
        }), new I({ code: "VGPU-COMPUTE-PASS-ASYNC", message: "computePass callbacks must be synchronous; await preparation before opening the frame.", where: "Frame.computePass" });
    } catch (w) {
      throw v = !0, w;
    } finally {
      d = !1, ce(this, zn, !1);
      try {
        bo(this.device, T(this, Tn), `${c}.end`, () => f.end());
      } catch (w) {
        if (!v)
          throw w;
      }
    }
  }
  pass(n, l) {
    var j;
    if (T(this, ti))
      throw Qd("Frame.pass");
    if (Ze(this.device, "Frame.pass"), T(this, zn))
      throw rs("Frame.pass");
    if (T(this, Vn) && !zh(ws(n) ? n : n.target))
      throw Zd("Frame.pass");
    const s = ws(n), c = typeof l == "function" ? l : (G) => G.draw(l), f = s ? n : n.target ?? this.defaultTarget;
    if (!f)
      throw ph("Frame.pass");
    if (zh(f) && T(this, Vn))
      throw $b("Frame.pass");
    const d = s ? void 0 : n.clear, m = d === !1;
    if (m && f.sampleCount === 4)
      throw Vx();
    const v = s ? void 0 : n.clearDepth;
    if (v !== void 0) {
      if (typeof v != "number" || !(v >= 0 && v <= 1))
        throw f0(v);
      if (m)
        throw Bx();
      if (!f.depth)
        throw f0(v, "but the target has no depth attachment, so clearDepth would have no effect.", "Create the target with depth: true (or a depth format), or drop clearDepth.");
    }
    const w = s ? void 0 : n.clearStencil;
    if (w !== void 0) {
      if (typeof w != "number" || !Number.isInteger(w) || w < 0 || w > 4294967295)
        throw d0(`received ${String(w)}; expected an integer in [0, 0xFFFFFFFF] (WebGPU GPUStencilValue).`);
      if (m)
        throw qx();
      const G = (j = f.depth) == null ? void 0 : j.format;
      if (!bs(G))
        throw d0(`received ${String(w)}, but the target's depth format ${G ? `"${G}"` : "(none)"} has no stencil aspect, so clearStencil would have no effect.`);
    }
    const b = s ? void 0 : n.depthReadOnly;
    if (b !== void 0 && typeof b != "boolean")
      throw Ha(`received ${ha(b)}; expected a boolean.`, "Pass depthReadOnly: true to open the pass with a read-only depth attachment, or omit it.");
    if (b) {
      if (!f.depth)
        throw Ha("is set, but the target has no depth attachment, so there is nothing to make read-only.", "Create the target with depth: true (or a depth format), or drop depthReadOnly.");
      if (f.sampleCount === 4)
        throw Hx();
      if (v !== void 0)
        throw Ha("cannot be combined with clearDepth; a read-only depth aspect omits its load/store ops and is never cleared.", "Remove clearDepth, or drop depthReadOnly.");
      if (w !== void 0)
        throw Ha("cannot be combined with clearStencil; a read-only stencil aspect omits its load/store ops and is never cleared.", "Remove clearStencil, or drop depthReadOnly.");
    }
    const y = s ? void 0 : Qz(n.viewport, this.device.gpu.limits, f.size), x = s ? void 0 : Zz(n.scissor, f.size), O = [];
    let D;
    try {
      const G = s || n.timer === void 0 ? void 0 : Y(this, Te, Bh).call(this, n.timer, f, O, Iz), X = s || n.visibility === void 0 ? void 0 : Y(this, Te, Bh).call(this, n.visibility, f, O, Kz), P = X == null ? void 0 : X.occlusion;
      let de = f.renderPassDescriptor({ clear: d === void 0 || d === !0 || d === !1 ? f.clearColor ?? um : d, preserve: m, clearDepth: v, clearStencil: w, depthReadOnly: b });
      G != null && G.timestampWrites && (de = { ...de, timestampWrites: G.timestampWrites }), P && (de = { ...de, occlusionQuerySet: P.querySet }), D = T(this, _i).beginRenderPass(de), y && D.setViewport(y.x, y.y, y.width, y.height, y.minDepth, y.maxDepth), x && D.setScissorRect(x[0], x[1], x[2], x[3]), ce(this, zn, !0);
      try {
        c(new jz(D, f, T(this, ut), b === !0, P, this, (ue) => {
          if (Ze(this.device, ue), T(this, ti))
            throw Qd(ue);
          if (!T(this, zn))
            throw rs(ue);
        }, T(this, Ns)));
      } finally {
        ce(this, zn, !1);
      }
    } catch (G) {
      Y(this, Te, Gh).call(this, O), cn(T(this, ut)), T(this, ut).length = 0, Kb(this.device);
      try {
        D == null || D.end();
      } catch {
      }
      throw G;
    }
    Zb(this.device, D, T(this, ut));
  }
  submit() {
    var c, f, d, m, v, w, b, y;
    if (T(this, Vn) || T(this, ti))
      return;
    if (Ze(this.device, "Frame.submit"), T(this, zn))
      throw rs("Frame.submit");
    ce(this, Vn, !0), (c = this.releaseLifecycle) == null || c.call(this);
    try {
      for (const x of Y(this, Te, Vh).call(this))
        x.finalizeFrame(this, T(this, _i));
    } catch (x) {
      throw (f = T(this, Gn)) == null || f.release(), Y(this, Te, qa).call(this, Y(this, Te, Ir).call(this)), x;
    }
    try {
      (d = T(this, Gn)) == null || d.flush();
    } catch (x) {
      throw (m = T(this, Gn)) == null || m.release(), Y(this, Te, qa).call(this, Y(this, Te, Ir).call(this)), x;
    }
    let n;
    const l = (v = T(this, ut)[0]) == null ? void 0 : v.context;
    l && ys(this.device, l);
    try {
      n = T(this, Tn).length ? bo(this.device, T(this, Tn), "Frame.finish", () => T(this, _i).finish()) : T(this, _i).finish();
    } catch (x) {
      Y(this, Te, qa).call(this, Y(this, Te, Ir).call(this));
      const O = l ? Mn(this.device) : void 0;
      cn(T(this, ut)), O && cn([O]);
      const D = (O == null ? void 0 : O.context) ?? l;
      if (!D)
        throw (w = T(this, Gn)) == null || w.release(), x;
      this.done = Y(this, Te, Ro).call(this, Y(this, Te, qh).call(this, D.label, D.group, x));
      return;
    }
    if (l) {
      const x = Mn(this.device);
      x && (T(this, ut)[0] = T(this, ut)[0] ? Lo(x, T(this, ut)[0]) : x);
    }
    const s = (b = T(this, ut)[0]) == null ? void 0 : b.context;
    s && ys(this.device, s);
    try {
      T(this, Tn).length ? bo(this.device, T(this, Tn), "Frame.submit", () => this.device.gpu.queue.submit([n])) : this.device.gpu.queue.submit([n]);
    } catch (x) {
      Y(this, Te, qa).call(this, Y(this, Te, Ir).call(this));
      const O = s ? Mn(this.device) : void 0;
      cn(T(this, ut)), O && cn([O]);
      const D = (O == null ? void 0 : O.context) ?? s;
      if (!D)
        throw (y = T(this, Gn)) == null || y.release(), x;
      this.done = Y(this, Te, Ro).call(this, Y(this, Te, qh).call(this, D.label, D.group, x));
      return;
    }
    if (s) {
      const x = Mn(this.device);
      x && (T(this, ut)[0] = T(this, ut)[0] ? Lo(x, T(this, ut)[0]) : x);
    }
    for (const x of Y(this, Te, Vh).call(this))
      x.frameSubmitted(this);
    Y(this, Te, qa).call(this, T(this, ca)), this.done = Y(this, Te, Ro).call(this, Promise.all([Qb(this.device, T(this, ut), { errorSink: this.errorSink }), hT(T(this, Tn), this.errorSink ?? ((x) => console.error(x)))]).then(() => {
    }));
  }
  /**
   * Discards the frame without submitting it: the command encoder is dropped (nothing this frame
   * encoded ever runs) and every telemetry instance it attached releases the retain it took on its
   * query ring, so a `timer(gpu)` / `visibility(gpu)` can be disposed for good without waiting for
   * `gpu.dispose()`. This is the explicit way out of the leak a manual `frame(gpu)` would otherwise
   * hold: a frame is never assumed abandoned, because an old frame can still be submitted.
   *
   * Idempotent, like `submit()`: cancelling twice is a no-op, and `submit()` after `cancel()` does
   * nothing. Cancelling a frame that was already submitted throws `VGPU-FRAME-SUBMITTED` — its work
   * is on the queue and cannot be taken back, so silently accepting the call would hide a real
   * lifecycle bug.
   */
  cancel() {
    var n, l;
    if (!T(this, ti)) {
      if (T(this, Vn))
        throw Zd("Frame.cancel");
      if (T(this, zn))
        throw rs("Frame.cancel");
      ce(this, ti, !0), (n = T(this, Gn)) == null || n.release(), T(this, Tn).length = 0, (l = this.releaseLifecycle) == null || l.call(this), Y(this, Te, qa).call(this, Y(this, Te, Ir).call(this)), T(this, xi).clear(), T(this, ca).clear(), cn(T(this, ut)), T(this, ut).length = 0;
    }
  }
}
_i = new WeakMap(), ut = new WeakMap(), Tn = new WeakMap(), Gn = new WeakMap(), Ns = new WeakMap(), xi = new WeakMap(), ca = new WeakMap(), Vn = new WeakMap(), ti = new WeakMap(), zn = new WeakMap(), Te = new WeakSet(), Hw = function(n) {
  if (T(this, ti))
    throw Qd(n);
  if (T(this, Vn))
    throw Zd(n);
  if (Ze(this.device, n), T(this, zn))
    throw rs(n);
}, /**
 * Ends the frame for telemetry instances that will never see a real frameSubmitted: a pass whose
 * callback threw, a frame whose finish/submit failed, or a canceled frame. Each one took a retain
 * on its query ring when it was attached to a pass descriptor (so a mid-frame dispose() cannot
 * destroy a set the frame still points at); without the matching release, a dispose() after the
 * failure leaves the ring alive forever. frameAbandoned() drops the instance's pending encoded
 * state as it releases: a resolve that never reached the queue must not be decoded — its staging
 * buffer holds stale bytes, which would surface as a phantom duration or a phantom "hidden".
 */
qa = function(n) {
  for (const l of [...n])
    l.frameAbandoned(this);
}, /** Every owner this frame attached, discarded ones included. */
Ir = function() {
  return [...T(this, xi), ...T(this, ca)];
}, /** Moves owners out of this frame's live set: they are neither finalized nor read back. */
Gh = function(n) {
  for (const l of [...n])
    T(this, xi).delete(l), T(this, ca).add(l);
}, Vh = function() {
  return [...T(this, xi)].filter((n) => !T(this, ca).has(n));
}, /**
 * Attaches one `FramePassOptions` telemetry value to this pass through the nominal attachment
 * protocol, so the frame never learns whether it is a timer span, a visibility or a future
 * scene-view generation: it only records the owner it must settle exactly once.
 */
Bh = function(n, l, s, c) {
  const f = d3(n);
  if (!f)
    throw c(n);
  let d;
  try {
    d = f[mw]({ frame: this, device: this.device, target: l });
  } catch (m) {
    throw Y(this, Te, Gh).call(this, T(this, xi)), m;
  }
  return T(this, xi).add(d.owner), s.push(d.owner), d;
}, qh = async function(n, l, s) {
  await Ko(this.device), Ze(this.device, "Frame.validation");
  const c = ol(n, l, s);
  this.errorSink ? await this.errorSink(c) : console.error(c);
}, Ro = function(n) {
  var s;
  const l = n.catch((c) => {
    const f = c instanceof I ? c : new I({ code: "VGPU-FRAME-COMPLETION", message: "GPU frame completion failed.", where: "Frame.done", cause: c });
    return this.errorSink ? this.errorSink(f) : console.error(f);
  }).finally(() => {
    var c;
    return (c = T(this, Gn)) == null ? void 0 : c.release();
  });
  return (s = this.trackSettled) == null || s.call(this, l), l;
}, qw = (n) => !Bv(Vn, n) || !T(n, Vn) && !T(n, ti);
var il;
class jz {
  constructor(n, l, s, c = !1, f, d, m, v) {
    q(this, "encoder");
    q(this, "target");
    q(this, "validations");
    q(this, "depthReadOnly");
    q(this, "occlusionSource");
    q(this, "frame");
    q(this, "assertFrameOpen");
    q(this, "capture");
    ne(this, il, !1);
    this.encoder = n, this.target = l, this.validations = s, this.depthReadOnly = c, this.occlusionSource = f, this.frame = d, this.assertFrameOpen = m, this.capture = v;
  }
  draw(n, l = {}) {
    var c;
    (c = this.assertFrameOpen) == null || c.call(this, "FramePass.draw");
    const s = Fz(n);
    this.depthReadOnly && Yz(s, this.target), s.encode(this.encoder, this.target, l, (f) => this.validations.push(f), this.capture);
  }
  /**
   * Wraps one or more draws in begin/endOcclusionQuery. The body ALWAYS executes; condition your
   * real draws on `q.hidden` outside.
   */
  occlusion(n, l) {
    var c;
    if ((c = this.assertFrameOpen) == null || c.call(this, "FramePass.occlusion"), !this.occlusionSource)
      throw Fx();
    if (T(this, il))
      throw Xx();
    const s = this.occlusionSource.beginQuery(n, this.frame);
    this.encoder.beginOcclusionQuery(s), ce(this, il, !0);
    try {
      typeof l == "function" ? l() : this.draw(l);
    } finally {
      ce(this, il, !1), this.encoder.endOcclusionQuery();
    }
  }
  bundles(...n) {
    var s;
    if ((s = this.assertFrameOpen) == null || s.call(this, "FramePass.bundles"), this.depthReadOnly)
      throw Ha("pass cannot replay bundles: bundle records bundles with writable depth/stencil, and WebGPU only executes read-only-recorded bundles in a read-only pass.", "Encode the draws directly with pass.draw(...) inside the depthReadOnly pass.", "FramePass.bundles");
    const l = n.map((c) => f3(c) ?? Xz());
    for (const c of l)
      c.assertReplayable(this.target);
    this.encoder.executeBundles(l.map((c) => c.gpu));
  }
}
il = new WeakMap();
function Yz(i, n) {
  var l;
  if (i.writesDepth())
    throw Ha(`pass cannot encode draw '${i.label}': its depth state writes depth (the default is write: true). Give the draw depth: { write: false } (or depth: false to disable depth testing).`, "Use depth: { write: false } on the draw, or open the pass without depthReadOnly.", "FramePass.draw");
  if (bs((l = n.depth) == null ? void 0 : l.format)) {
    const s = i.stencilWritingOps();
    if (s.length)
      throw Ha(`pass cannot encode draw '${i.label}': its stencil ops can write (${s.join(", ")}), and the pass's stencil aspect is read-only too.`, 'Use "keep" for those ops or stencil writeMask: 0, or open the pass without depthReadOnly.', "FramePass.draw");
  }
}
function Fz(i) {
  const n = o3(i);
  if (!n)
    throw new TypeError("Invalid Effect instance: pass.draw() expects a Draw or an Effect created by this library.");
  return n;
}
function Xz() {
  throw new I({ code: "VGPU-R3-BUNDLE-INVALID", message: "p.bundles() expected bundles created by bundle(gpu, { target }, cb).", where: "FramePass.bundles" });
}
function Iz(i) {
  return jx(`FramePassOptions.timer received ${ha(i)}; expected a TimerSpan from timer.span(name).`, 'Create const passTimer = timer(gpu) once, then pass passTimer.span("name") per pass.', "Frame.pass");
}
function Kz(i) {
  return Yx(`FramePassOptions.visibility received ${ha(i)}; expected a Visibility from visibility(gpu).`, "Create const vis = visibility(gpu) once, then pass { target, visibility: vis } per pass.", "Frame.pass");
}
function Qz(i, n, l) {
  if (i === void 0)
    return;
  if (typeof i != "object" || i === null || Array.isArray(i))
    throw Si(`received ${ha(i)}; expected { x?, y?, width, height, minDepth?, maxDepth? }.`);
  const { x: s = 0, y: c = 0, width: f, height: d, minDepth: m = 0, maxDepth: v = 1 } = i;
  for (const [x, O] of [["x", s], ["y", c], ["width", f], ["height", d], ["minDepth", m], ["maxDepth", v]])
    if (typeof O != "number" || !Number.isFinite(O))
      throw Si(`${x} received ${ha(O)}; expected a finite number.`);
  const w = n.maxTextureDimension2D, b = w * 2, y = `target is ${l[0]}x${l[1]}px, device maxTextureDimension2D is ${w}`;
  if (!(f >= 0 && f <= w))
    throw Si(`width ${f} is outside [0, ${w}] (${y}).`);
  if (!(d >= 0 && d <= w))
    throw Si(`height ${d} is outside [0, ${w}] (${y}).`);
  if (!(s >= -b && s + f <= b - 1))
    throw Si(`x ${s} with width ${f} is outside [${-b}, ${b - 1}] (${y}).`);
  if (!(c >= -b && c + d <= b - 1))
    throw Si(`y ${c} with height ${d} is outside [${-b}, ${b - 1}] (${y}).`);
  if (!(m >= 0 && m <= 1))
    throw Si(`minDepth ${m} is outside [0, 1].`);
  if (!(v >= 0 && v <= 1))
    throw Si(`maxDepth ${v} is outside [0, 1].`);
  if (!(m <= v))
    throw Si(`minDepth ${m} exceeds maxDepth ${v}.`);
  return { x: s, y: c, width: f, height: d, minDepth: m, maxDepth: v };
}
function Zz(i, n) {
  if (i === void 0)
    return;
  if (!Array.isArray(i) || i.length !== 4)
    throw Kd(`received ${ha(i)}; expected [x, y, width, height].`);
  const [l, s, c, f] = i;
  for (const [v, w] of [["x", l], ["y", s], ["width", c], ["height", f]])
    if (typeof w != "number" || !Number.isInteger(w) || w < 0)
      throw Kd(`${v} received ${ha(w)}; expected a non-negative integer.`);
  const [d, m] = n;
  if (l + c > d || s + f > m)
    throw Kd(`[${l}, ${s}, ${c}, ${f}] exceeds the target's current size ${d}x${m}px (x + width <= ${d}, y + height <= ${m}).`);
  return [l, s, c, f];
}
function ha(i) {
  return typeof i == "string" ? `'${i}'` : Array.isArray(i) ? `[${i.map((n) => ha(n)).join(", ")}]` : typeof i == "object" && i !== null ? "an object" : String(i);
}
function Pz(i) {
  return i !== null && (typeof i == "object" || typeof i == "function") && typeof i.then == "function";
}
var al, Os, Hh;
class Jz {
  /**
   * @param trackLoop Lifecycle hook for the owning gpu: called with each started loop handle and
   * returns the untrack function the handle runs when it stops on its own, so `gpu.dispose()` can
   * stop the loops still running without holding on to the ones already stopped.
   */
  constructor(n, l, s, c) {
    ne(this, Os);
    q(this, "createFrame");
    q(this, "advance");
    q(this, "trackLoop");
    q(this, "assertActive");
    ne(this, al, !1);
    this.createFrame = n, this.advance = l, this.trackLoop = s, this.assertActive = c;
  }
  frame(n) {
    return Y(this, Os, Hh).call(this, n, "frame");
  }
  loop(n, l = {}) {
    var O;
    let s = !1;
    const c = globalThis.requestAnimationFrame ?? ((D) => setTimeout(() => D(performance.now()), 16)), f = globalThis.cancelAnimationFrame ?? ((D) => clearTimeout(D)), d = l.fps && l.fps > 0 ? 1e3 / l.fps : 0;
    let m, v = 0, w;
    const b = () => {
      s = !0, f(v), w == null || w(), w = void 0;
    }, y = (D) => {
      if (!s) {
        if (eA(D, m, d)) {
          m = D;
          try {
            Y(this, Os, Hh).call(this, n, "frameLoop");
          } catch (j) {
            throw b(), j;
          }
        }
        s || (v = c(y));
      }
    };
    v = c(y);
    const x = { stop: b };
    return w = (O = this.trackLoop) == null ? void 0 : O.call(this, x), x;
  }
}
al = new WeakMap(), Os = new WeakSet(), Hh = function(n, l) {
  var s;
  if (T(this, al) || ZT())
    throw Lb();
  (s = this.assertActive) == null || s.call(this, l), ce(this, al, !0), JT();
  try {
    this.advance();
    const c = this.createFrame();
    if (n) {
      try {
        const f = n(c);
        if (Pz(f))
          throw Promise.resolve(f).catch(() => {
          }), rE(l);
      } catch (f) {
        if (qw(c))
          try {
            c.cancel();
          } catch {
          }
        throw f;
      }
      c.submit();
    }
    return c;
  } finally {
    WT(), ce(this, al, !1);
  }
};
const Wz = 1;
function eA(i, n, l) {
  return n === void 0 || l <= 0 ? !0 : i - n >= l - Wz;
}
function uh(i) {
  const n = [];
  for (const l of i)
    try {
      l.destroy();
    } catch (s) {
      n.push(s);
    }
  if (n.length)
    throw n[0];
}
function lb(i, n) {
  return new tA(Ja(i, "target").device, n);
}
var Rs, Pa, ni, Bn, rl, ll, sl, At, Co, jw, jh, Yw, Fw, Xw;
class tA {
  constructor(n, l) {
    ne(this, At);
    q(this, "device");
    q(this, "resourceIdentity", Xo("render-target"));
    ne(this, Rs, new Io());
    ne(this, Pa, /* @__PURE__ */ new Set());
    ne(this, ni);
    ne(this, Bn);
    ne(this, rl);
    ne(this, ll, !1);
    ne(this, sl, !1);
    q(this, "options");
    this.device = n, $0(l, n), this.options = Object.freeze({
      ...l,
      size: Object.freeze([...l.size]),
      ...l.colors ? { colors: Object.freeze(l.colors.map((s) => Object.freeze({ ...s }))) } : {}
    }), ce(this, rl, l.clearColor === void 0 ? um : qo(l.clearColor, "target.clearColor")), ce(this, ni, this.options.size), ce(this, Bn, Y(this, At, jh).call(this, T(this, ni)));
  }
  get gpu() {
    return this.color.gpu;
  }
  get size() {
    return T(this, ni);
  }
  get texelSize() {
    return [1 / T(this, ni)[0], 1 / T(this, ni)[1]];
  }
  /** Resolved, sampleable color texture. For MSAA targets, render passes resolve into this texture. */
  get color() {
    return T(this, Bn).colors[0];
  }
  /** Resolved, sampleable color textures. For MSAA targets, render passes resolve into these textures. */
  get colors() {
    return T(this, Bn).colors;
  }
  get depth() {
    return T(this, Bn).depth;
  }
  get format() {
    var n;
    return ((n = No(this.options)[0]) == null ? void 0 : n.format) ?? "rgba8unorm";
  }
  /** Default clear color of this target; passes that clear without naming a color use it. */
  get clearColor() {
    return om(T(this, rl));
  }
  set clearColor(n) {
    ce(this, rl, qo(n, "target.clearColor"));
  }
  get sampleCount() {
    return aw(this.options);
  }
  resize(n) {
    if (Y(this, At, Co).call(this, "Target.resize"), T(this, sl))
      throw new I({ code: "VGPU-TARGET-RESIZE-REENTRANT", message: "Cannot resize a target from its replacement callbacks.", where: "Target.resize" });
    if ($0({ ...this.options, size: n }, this.device), !cs(T(this, ni), n)) {
      ce(this, sl, !0);
      try {
        const l = Object.freeze([...n]), s = Y(this, At, jh).call(this, l), c = T(this, Bn);
        ce(this, ni, l), ce(this, Bn, s);
        try {
          Y(this, At, jw).call(this);
        } finally {
          uh(c.all);
        }
      } finally {
        ce(this, sl, !1);
      }
    }
  }
  onDestroy(n) {
    return T(this, Rs).onDestroy(this, n);
  }
  onTexturesRecreated(n) {
    return Y(this, At, Co).call(this, "Target.onTexturesRecreated"), T(this, Pa).add(n), () => {
      T(this, Pa).delete(n);
    };
  }
  destroy() {
    if (!T(this, ll)) {
      ce(this, ll, !0);
      try {
        T(this, Rs).emit(this);
      } finally {
        T(this, Pa).clear(), uh(T(this, Bn).all);
      }
    }
  }
  renderPassDescriptor(n = {}) {
    Y(this, At, Co).call(this, "Target.renderPassDescriptor");
    const { clear: l = [0, 0, 0, 1], preserve: s, clearDepth: c, clearStencil: f, depthReadOnly: d } = n;
    return {
      colorAttachments: this.colors.map((m, v) => {
        var w;
        return rw(m, (w = T(this, Bn).msaaColors) == null ? void 0 : w[v], l, s);
      }),
      depthStencilAttachment: this.depth ? lw(this.depth, s, c, f, d) : void 0
    };
  }
}
Rs = new WeakMap(), Pa = new WeakMap(), ni = new WeakMap(), Bn = new WeakMap(), rl = new WeakMap(), ll = new WeakMap(), sl = new WeakMap(), At = new WeakSet(), Co = function(n) {
  if (T(this, ll))
    throw new I({ code: "VGPU-TARGET-DESTROYED", message: `Target '${this.options.label ?? "target"}' is destroyed.`, where: n, fix: "Create a new target; destroyed targets cannot be resized or rendered." });
  Ze(this.device, n);
}, jw = function() {
  const n = [];
  for (const l of [...T(this, Pa)])
    try {
      l();
    } catch (s) {
      n.push(s);
    }
  if (n.length)
    throw n[0];
}, jh = function(n) {
  const l = [], s = (c) => {
    const f = this.device.createTexture(c);
    return l.push(f), f;
  };
  try {
    const c = Y(this, At, Yw).call(this, n, s), f = this.sampleCount === 4 ? Y(this, At, Fw).call(this, n, s) : void 0, d = Y(this, At, Xw).call(this, n, s);
    return { colors: Object.freeze(c), msaaColors: f && Object.freeze(f), depth: d, all: l };
  } catch (c) {
    try {
      uh(l);
    } catch {
    }
    throw c;
  }
}, Yw = function(n, l) {
  return No(this.options).map((s, c) => l({
    kind: "2d",
    size: n,
    format: s.format,
    usage: ["render_attachment", "texture_binding", "copy_src"],
    sampleCount: 1,
    label: this.options.label ? `${this.options.label}.color${c}.resolve` : void 0
  }));
}, Fw = function(n, l) {
  return No(this.options).map((s, c) => l({
    kind: "2d",
    size: n,
    format: s.format,
    usage: ["render_attachment"],
    sampleCount: 4,
    label: this.options.label ? `${this.options.label}.color${c}` : void 0
  }));
}, Xw = function(n, l) {
  const s = iw(this.options);
  return s ? l({
    kind: "2d",
    size: n,
    format: s,
    // texture_binding lets later passes read the depth (fog, occlusion, SSAO) without a copy.
    usage: ["render_attachment", "texture_binding"],
    sampleCount: this.sampleCount,
    label: this.options.label ? `${this.options.label}.depth` : void 0
  }) : void 0;
};
function nA(i, n, l = "read-write") {
  const s = Ja(i, "storage"), c = typeof l == "string" ? { access: l } : l, f = iA(s.device, n, c.access ?? "read-write", void 0, c.indirect ?? !1);
  return bE(s, f, (d) => d.destroy(), (d) => {
    f.onDestroy(d);
  });
}
class pm {
  constructor(n, l) {
    q(this, "size");
    q(this, "access");
    q(this, "buffer");
    this.buffer = n, this.access = l, this.size = n.options.size;
  }
  static create(n, l, s, c, f = !1) {
    const d = f ? ["storage", "copy_dst", "copy_src", "indirect"] : ["storage", "copy_dst", "copy_src"], m = n.createBuffer({
      size: l,
      usage: d,
      label: c
    });
    return new pm(m, s);
  }
  read() {
    return this.buffer.read(this.size);
  }
  write(n, l = 0) {
    this.buffer.write(aA(n), l);
  }
  get gpu() {
    return this.buffer.gpu;
  }
  get resourceIdentity() {
    return this.buffer.resourceIdentity;
  }
  onDestroy(n) {
    return this.buffer.onDestroy(n);
  }
  /** Frees the GPU allocation. Idempotent; bind groups holding it are invalidated through the buffer's destroy signal. */
  destroy() {
    this.buffer.destroy();
  }
}
function iA(i, n, l, s, c = !1) {
  return pm.create(i, n, l, s, c);
}
function aA(i) {
  if (i instanceof ArrayBuffer || ArrayBuffer.isView(i))
    return i;
  throw new TypeError("StorageBuffer.write() requires ArrayBuffer or ArrayBufferView.");
}
function rA(i) {
  return mE("browser", i);
}
const lA = { stiffness: 1100, damping: 26 }, sA = { stiffness: 420, damping: 30 }, uA = { stiffness: 900, damping: 60 }, sb = { stiffness: 300, damping: 34 };
function oA({ stiffness: i }) {
  return { stiffness: i, damping: 2 * Math.sqrt(i) };
}
const cA = 1 / 240;
function xo(i, n, l, { stiffness: s, damping: c }) {
  let f = Math.min(Math.max(l, 0), 0.1);
  for (; f > 1e-6; ) {
    const d = Math.min(cA, f), m = s * (n - i.value) - c * i.velocity;
    i.velocity += m * d, i.value += i.velocity * d, f -= d;
  }
  return Math.abs(n - i.value) < 1e-4 && Math.abs(i.velocity) < 1e-3 && (i.value = n, i.velocity = 0), i.value;
}
function Yr(i, n, l, s) {
  return s <= 0 ? n : n + (i - n) * Math.exp(-Math.max(l, 0) / s);
}
function fA(i) {
  return i <= 0.04045 ? i / 12.92 : ((i + 0.055) / 1.055) ** 2.4;
}
function dA(i) {
  const n = Math.min(4e4, Math.max(1e3, i)) / 100, l = n <= 66 ? 255 : 329.698727446 * (n - 60) ** -0.1332047592, s = n <= 66 ? 99.4708025861 * Math.log(n) - 161.1195681661 : 288.1221695283 * (n - 60) ** -0.0755148492, c = n >= 66 ? 255 : n <= 19 ? 0 : 138.5177312231 * Math.log(n - 10) - 305.0447927307, f = [l, s, c].map((m) => fA(Math.min(255, Math.max(0, m)) / 255)), d = Math.max(...f, 1e-6);
  return [f[0] / d, f[1] / d, f[2] / d];
}
function Yh(i) {
  return 110 + 640 * i * i;
}
function Iw(i) {
  const n = Math.hypot(i, 360);
  return i / n / (1 + n * n / (1100 * 1100));
}
const hA = Iw(Yh(0.55));
function mA(i) {
  return Math.min(1.5, Math.max(0.7, (hA / Iw(i)) ** 0.55));
}
function pA(i) {
  return 0.25 + 2.1 * i;
}
function gA(i) {
  return 0.2 + 1.6 * i;
}
const Kw = (i) => (i !== null && typeof i == "object" && Object.values(Object.freeze(i)).forEach(Kw), i), yA = /* @__PURE__ */ Kw({ version: 2, wgsl: `// Pass 1: the moulded surface as a height field, one texel per canvas CSS px.
// Every DOM control is a record in a storage buffer (surfaces.ts packs them);
// each adds its relief to the flat tabletop: panels and keys rise, slider
// grooves and switch tracks sink, thumbs, switch knobs and the big knob rise
// out of them.
//
// Output: r = height (CSS px), g = accent (0 plastic → 1 orange),
//         b = emission (lit LEDs and fills, with their glow on the plastic),
//         a = gloss: 0 is the matte tabletop, 0.2 satin panels, up to 1 polished caps.

const KIND_PANEL = 0u;
const KIND_KEY = 1u;
const KIND_SLIDER = 2u;
const KIND_SWITCH = 3u;
const KIND_KNOB = 4u;
const TAU = 6.2831853;
const PANEL_GLOSS = 0.2;

struct Surface {
  rect: vec4f,  // centre.xy, half size.xy (canvas CSS px)
  shape: vec4f, // kind, corner radius, elevation, bevel
  state: vec4f, // hover, press, value, active
  extra: vec4f, // slider: thumb radius, thumb height, groove half height
                // switch: knob radius, knob height, inset
                // knob:   LED ring radius, LED count
}

struct Scene {
  size: vec2f,
  count: u32,
  depth: f32,
}

@group(0) @binding(0) var<storage, read> surfaces: array<Surface>;
@group(0) @binding(1) var<uniform> scene: Scene;

struct Relief {
  height: f32,
  accent: f32,
  emission: f32,
  gloss: f32,
}

fn sdRoundRect(p: vec2f, half: vec2f, radius: f32) -> f32 {
  let r = min(radius, min(half.x, half.y));
  let q = abs(p) - half + r;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// Rounded shoulder from 0 at the edge to 1 a bevel inside it: a crisp crease
// where it meets the surface below, flat on top.
fn shoulder(inside: f32, bevel: f32) -> f32 {
  let t = clamp(inside / max(bevel, 1e-3), 0.0, 1.0);
  return t * (2.0 - t);
}

// Quarter-sine fillet for the big panels: a soft rounded top, but still a
// visible crease where the moulding meets the tabletop.
fn fillet(inside: f32, bevel: f32) -> f32 {
  let t = clamp(inside / max(bevel, 1e-3), 0.0, 1.0);
  return sin(t * 1.5707963);
}

// 1 inside a disc of \`radius\`, with a one-pixel antialiased rim.
fn disc(d: f32) -> f32 {
  return clamp(0.5 - d, 0.0, 1.0);
}

fn addPanel(relief: ptr<function, Relief>, p: vec2f, s: Surface) {
  let d = sdRoundRect(p - s.rect.xy, s.rect.zw, s.shape.y);
  (*relief).height += s.shape.z * scene.depth * fillet(-d, s.shape.w);
  // Panels are satin plastic; anything with gloss 0 is the tabletop.
  (*relief).gloss = max((*relief).gloss, PANEL_GLOSS * clamp(0.5 - d, 0.0, 1.0));
}

fn addKey(relief: ptr<function, Relief>, p: vec2f, s: Surface) {
  let local = p - s.rect.xy;
  let d = sdRoundRect(local, s.rect.zw, s.shape.y);
  if (d > 0.0) {
    return;
  }
  let hover = s.state.x;
  let press = s.state.y;
  let lit = s.state.w;
  // Pressed, the key sinks to a sliver above the panel; hovered, it lifts.
  let rise = s.shape.z * scene.depth * (1.0 - 0.78 * press) + 2.5 * hover * (1.0 - press);
  // A shallow dish on top, deeper while pressed.
  let uvKey = local / max(s.rect.zw - vec2f(s.shape.w), vec2f(1.0));
  let dish = (1.0 - min(dot(uvKey, uvKey), 1.0)) * (0.9 + 1.4 * press);
  let top = shoulder(-d, s.shape.w);
  (*relief).height += rise * top - dish * top;
  // An LED slot near the top edge, orange when the preset is selected.
  let ledCenter = vec2f(0.0, -s.rect.w + s.shape.w + 4.0);
  let led = sdRoundRect(local - ledCenter, vec2f(7.0, 1.6), 1.6);
  let slot = disc(led);
  (*relief).height -= 0.8 * slot;
  (*relief).accent = max((*relief).accent, slot * (0.35 + 0.65 * lit));
  (*relief).emission = max((*relief).emission, slot * lit * 1.6 + lit * 0.22 * exp(-max(led, 0.0) / 7.0));
  (*relief).gloss = max((*relief).gloss, 0.55 * top);
}

fn addSlider(relief: ptr<function, Relief>, p: vec2f, s: Surface) {
  let local = p - s.rect.xy;
  let thumbRadius = s.extra.x;
  let grooveHalf = s.extra.z;
  let travel = max(s.rect.z - thumbRadius, 0.0);
  let thumbX = -travel + 2.0 * travel * s.state.z;
  // The groove spans the input; its floor is lit orange up to the thumb.
  let groove = sdRoundRect(local, vec2f(s.rect.z, grooveHalf), grooveHalf);
  let sunk = shoulder(-groove, s.shape.w);
  let recess = s.shape.z * sunk * mix(1.0, scene.depth, 0.5);
  (*relief).height += recess;
  let fill = sunk * step(local.x, thumbX);
  (*relief).accent = max((*relief).accent, fill);
  (*relief).emission = max((*relief).emission, fill * 0.55);
  // Eleven engraved ticks under the groove, one per tenth of the travel.
  let spacing = max(2.0 * travel / 10.0, 1.0);
  let toTick = abs(fract((local.x + travel) / spacing + 0.5) - 0.5) * spacing;
  let tickBand = step(abs(local.y - (grooveHalf + 9.0)), 3.0) * step(abs(local.x), travel + 1.0);
  (*relief).height -= 0.7 * disc(toTick - 0.6) * tickBand;
  // The thumb: a domed cap with a finger dimple that dips while dragged and
  // lifts while hovered.
  let toThumb = length(local - vec2f(thumbX, 0.0));
  let thumb = toThumb - thumbRadius;
  if (thumb < 0.0) {
    let cap = shoulder(-thumb, thumbRadius * 0.55);
    let lift = s.extra.y * scene.depth * (1.0 - 0.3 * s.state.y) + 1.5 * s.state.x;
    let dimple = 0.8 * (1.0 - smoothstep(0.0, 5.0, toThumb));
    // The cap stands on the panel, not in the groove it covers.
    (*relief).height += cap * (lift - dimple - recess);
    (*relief).accent *= 1.0 - cap;
    (*relief).emission *= 1.0 - cap;
    (*relief).gloss = max((*relief).gloss, 0.8 * cap);
  }
}

fn addSwitch(relief: ptr<function, Relief>, p: vec2f, s: Surface) {
  let local = p - s.rect.xy;
  let track = sdRoundRect(local, s.rect.zw, s.shape.y);
  if (track > 1.0) {
    return;
  }
  let sunk = shoulder(-track, s.shape.w);
  let lit = s.state.w;
  (*relief).height += s.shape.z * sunk * mix(1.0, scene.depth, 0.5);
  (*relief).accent = max((*relief).accent, sunk * lit);
  (*relief).emission = max((*relief).emission, sunk * lit * 0.4);
  let knobRadius = s.extra.x;
  let inset = s.extra.z;
  let travel = max(s.rect.z - knobRadius - inset, 0.0);
  let knobCenter = vec2f(-travel + 2.0 * travel * s.state.z, 0.0);
  let knob = length(local - knobCenter) - knobRadius;
  if (knob < 0.0) {
    let cap = shoulder(-knob, knobRadius * 0.6);
    let lift = s.extra.y * scene.depth * (1.0 - 0.25 * s.state.y) + 1.2 * s.state.x;
    (*relief).height += cap * (lift - s.shape.z * mix(1.0, scene.depth, 0.5) * sunk);
    (*relief).accent *= 1.0 - cap;
    (*relief).emission *= 1.0 - cap;
    (*relief).gloss = max((*relief).gloss, 0.7 * cap);
  }
}

fn addKnob(relief: ptr<function, Relief>, p: vec2f, s: Surface) {
  let local = p - s.rect.xy;
  let radius = s.rect.z;
  let r = length(local);
  let value = s.state.z;
  // Angles run clockwise from 12 o'clock (canvas y points down). The dial
  // sweeps 270°, from 7:30 (value 0) to 4:30 (value 1).
  let sweep = 0.75 * TAU;
  let start = -0.375 * TAU;
  let angle = start + sweep * value;
  let theta = atan2(local.x, -local.y);
  // LED dots around the dial; the ones up to the value glow.
  let ledRing = s.extra.x;
  let leds = s.extra.y;
  let ledStep = sweep / max(leds - 1.0, 1.0);
  var fromStart = fract((theta - start) / TAU) * TAU;
  // Fold the gap at the bottom onto its nearer end.
  fromStart -= select(0.0, TAU, fromStart > 0.5 * (sweep + TAU));
  let index = clamp(round(fromStart / ledStep), 0.0, leds - 1.0);
  let dotAngle = start + index * ledStep;
  let dotDistance = length(local - vec2f(sin(dotAngle), -cos(dotAngle)) * ledRing) - 3.2;
  let dotLit = step(index, value * (leds - 1.0) + 0.5);
  let dotMask = disc(dotDistance);
  (*relief).height -= 0.9 * dotMask;
  (*relief).accent = max((*relief).accent, dotMask * (0.25 + 0.75 * dotLit));
  (*relief).emission = max((*relief).emission, dotLit * (dotMask + 0.22 * exp(-max(dotDistance, 0.0) / 6.0)));
  if (r > radius + 1.0) {
    return;
  }
  let body = r - radius;
  let side = shoulder(-body, s.shape.w);
  // Held, the dial sinks a little into the panel, as if pushed while turned.
  let press = s.state.y;
  var height = side * (s.shape.z * scene.depth * (1.0 - 0.22 * press) + 1.2 * s.state.x * (1.0 - press));
  // Knurled skirt: fine ridges that turn with the dial.
  let spin = angle * 1.0;
  let knurl = smoothstep(radius - 16.0, radius - 12.0, r) * (1.0 - smoothstep(radius - 3.0, radius, r));
  height += 0.9 * knurl * cos(48.0 * (theta - spin));
  // A shallow dished cap inside the skirt.
  let capR = radius - 17.0;
  let capT = clamp(r / max(capR, 1.0), 0.0, 1.0);
  height -= 2.2 * (1.0 - capT * capT) * step(r, capR) - 0.6 * smoothstep(capR - 1.5, capR + 0.5, r) * step(r, capR + 3.0);
  // The pointer groove from the cap towards the edge, orange-filled.
  let dir = vec2f(sin(angle), -cos(angle));
  let along = dot(local, dir);
  let across = abs(dot(local, vec2f(-dir.y, dir.x)));
  let groove = max(across - 2.4, max(capR * 0.35 - along, along - (capR - 6.0)));
  let groovePaint = disc(groove);
  height -= 1.6 * groovePaint;
  (*relief).height += height;
  (*relief).accent = max((*relief).accent * (1.0 - side), groovePaint);
  (*relief).emission = max((*relief).emission * (1.0 - side), groovePaint * 0.6);
  (*relief).gloss = max((*relief).gloss, 0.6 * side);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = uv * scene.size;
  var relief = Relief(0.0, 0.0, 0.0, 0.0);
  let count = min(scene.count, arrayLength(&surfaces));
  for (var i = 0u; i < count; i++) {
    let s = surfaces[i];
    // Skip records whose box (plus LED rings and glow) is far from this texel.
    let margin = select(14.0, s.extra.x + 18.0 - s.rect.z, u32(s.shape.x) == KIND_KNOB);
    let outside = abs(p - s.rect.xy) - s.rect.zw - vec2f(max(margin, 14.0));
    if (max(outside.x, outside.y) > 0.0) {
      continue;
    }
    switch u32(s.shape.x) {
      case KIND_PANEL: { addPanel(&relief, p, s); }
      case KIND_KEY: { addKey(&relief, p, s); }
      case KIND_SLIDER: { addSlider(&relief, p, s); }
      case KIND_SWITCH: { addSwitch(&relief, p, s); }
      case KIND_KNOB: { addKnob(&relief, p, s); }
      default: {}
    }
  }
  return vec4f(relief.height, relief.accent, relief.emission, relief.gloss);
}
`, reflection: { bindings: [{ group: 0, binding: 0, name: "surfaces", mangledName: "surfaces", type: { kind: "array", element: { kind: "identifier", name: "Surface", mangledName: "_vgsl_20f5af60__Surface" } }, kind: "buffer", addressSpace: "storage", access: "read", layout: { name: "surfaces", mangledName: "surfaces", layoutMode: "wgsl-host-shareable-v1", type: { kind: "array", element: { kind: "identifier", name: "Surface", mangledName: "_vgsl_20f5af60__Surface" } }, align: 16, stride: 64, element: { name: "surfaces[]", mangledName: "surfaces[]", layoutMode: "wgsl-host-shareable-v1", type: { kind: "identifier", name: "Surface", mangledName: "_vgsl_20f5af60__Surface" }, align: 16, size: 64, members: [{ name: "rect", offset: 0, align: 16, size: 16, type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, layout: { name: "rect", mangledName: "rect", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, align: 16, size: 16 } }, { name: "shape", offset: 16, align: 16, size: 16, type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, layout: { name: "shape", mangledName: "shape", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, align: 16, size: 16 } }, { name: "state", offset: 32, align: 16, size: 16, type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, layout: { name: "state", mangledName: "state", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, align: 16, size: 16 } }, { name: "extra", offset: 48, align: 16, size: 16, type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, layout: { name: "extra", mangledName: "extra", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, align: 16, size: 16 } }] }, runtimeSized: !0 }, bindingLayout: { kind: "buffer", buffer: { type: "read-only-storage", hasDynamicOffset: !1 } } }, { group: 0, binding: 1, name: "scene", mangledName: "scene", type: { kind: "identifier", name: "Scene", mangledName: "_vgsl_20f5af60__Scene" }, kind: "buffer", addressSpace: "uniform", struct: { name: "Scene", mangledName: "_vgsl_20f5af60__Scene", members: [{ name: "size", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } } }, { name: "count", type: { kind: "scalar", name: "u32" } }, { name: "depth", type: { kind: "scalar", name: "f32" } }] }, layout: { name: "scene", mangledName: "scene", layoutMode: "wgsl-host-shareable-v1", type: { kind: "identifier", name: "Scene", mangledName: "_vgsl_20f5af60__Scene" }, align: 8, size: 16, members: [{ name: "size", offset: 0, align: 8, size: 8, type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, layout: { name: "size", mangledName: "size", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, align: 8, size: 8 } }, { name: "count", offset: 8, align: 4, size: 4, type: { kind: "scalar", name: "u32" }, layout: { name: "count", mangledName: "count", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "u32" }, align: 4, size: 4 } }, { name: "depth", offset: 12, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "depth", mangledName: "depth", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }] }, bindingLayout: { kind: "buffer", buffer: { type: "uniform", hasDynamicOffset: !1, minBindingSize: 16 } } }], entryPoints: [{ name: "fs_main", mangledName: "fs_main", stage: "fragment", bindings: [{ group: 0, binding: 0 }, { group: 0, binding: 1 }], samplingPairs: [] }], overrides: [], featuresRequired: [], aliases: [], structs: [{ name: "Surface", mangledName: "_vgsl_20f5af60__Surface", members: [{ name: "rect", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } } }, { name: "shape", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } } }, { name: "state", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } } }, { name: "extra", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } } }] }, { name: "Scene", mangledName: "_vgsl_20f5af60__Scene", members: [{ name: "size", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } } }, { name: "count", type: { kind: "scalar", name: "u32" } }, { name: "depth", type: { kind: "scalar", name: "f32" } }] }, { name: "Relief", mangledName: "_vgsl_20f5af60__Relief", members: [{ name: "height", type: { kind: "scalar", name: "f32" } }, { name: "accent", type: { kind: "scalar", name: "f32" } }, { name: "emission", type: { kind: "scalar", name: "f32" } }, { name: "gloss", type: { kind: "scalar", name: "f32" } }] }], hostShareableLayouts: [{ name: "surfaces", mangledName: "surfaces", layoutMode: "wgsl-host-shareable-v1", type: { kind: "array", element: { kind: "identifier", name: "Surface", mangledName: "_vgsl_20f5af60__Surface" } }, align: 16, stride: 64, element: { name: "surfaces[]", mangledName: "surfaces[]", layoutMode: "wgsl-host-shareable-v1", type: { kind: "identifier", name: "Surface", mangledName: "_vgsl_20f5af60__Surface" }, align: 16, size: 64, members: [{ name: "rect", offset: 0, align: 16, size: 16, type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, layout: { name: "rect", mangledName: "rect", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, align: 16, size: 16 } }, { name: "shape", offset: 16, align: 16, size: 16, type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, layout: { name: "shape", mangledName: "shape", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, align: 16, size: 16 } }, { name: "state", offset: 32, align: 16, size: 16, type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, layout: { name: "state", mangledName: "state", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, align: 16, size: 16 } }, { name: "extra", offset: 48, align: 16, size: 16, type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, layout: { name: "extra", mangledName: "extra", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 4, element: { kind: "scalar", name: "f32" } }, align: 16, size: 16 } }] }, runtimeSized: !0 }, { name: "scene", mangledName: "scene", layoutMode: "wgsl-host-shareable-v1", type: { kind: "identifier", name: "Scene", mangledName: "_vgsl_20f5af60__Scene" }, align: 8, size: 16, members: [{ name: "size", offset: 0, align: 8, size: 8, type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, layout: { name: "size", mangledName: "size", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, align: 8, size: 8 } }, { name: "count", offset: 8, align: 4, size: 4, type: { kind: "scalar", name: "u32" }, layout: { name: "count", mangledName: "count", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "u32" }, align: 4, size: 4 } }, { name: "depth", offset: 12, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "depth", mangledName: "depth", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }] }] }, sourceChecksum: "fnv1a64-utf16le-v1:d7354f26bdfc3f0a", producer: "@vgpu/wgsl/prepare-v2", functionExports: [] }), Qw = (i) => (i !== null && typeof i == "object" && Object.values(Object.freeze(i)).forEach(Qw), i), vA = /* @__PURE__ */ Qw({ version: 2, wgsl: `// vgsl-module: /app/applet/physical-ui/occlusion.wgsl
// Pass 2: how much lamp light and sky light reach each texel of the height
// field, at the field's resolution (one texel per CSS px).
//
// r = soft shadow: a short march from the surface toward the lamp, keeping the
//     narrowest clearance over the field per distance travelled, compared
//     with the lamp's angular size (inside that cone is penumbra, a ray that
//     dips under the field is umbra).
// g = ambient occlusion: how much the surroundings rise above this texel.

     

const _vgsl_7ed35401__SHADOW_STEPS = 24;
const _vgsl_7ed35401__MAX_RELIEF = 48.0;
const _vgsl_7ed35401__MAX_REACH = 160.0;

struct _vgsl_7ed35401__Light {
  /** Lamp position in canvas CSS px; z is its height above the tabletop. */
  position: vec3f,
  /** Lamp radius in CSS px: a bigger lamp casts softer shadows. */
  radius: f32,
  /** Field size in CSS px. */
  size: vec2f,
  /** Content-space position of the canvas's top-left corner, to anchor noise. */
  origin: vec2f,
  shadows: f32,
  occlusion: f32,
}

@group(0) @binding(0) var field: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> light: _vgsl_7ed35401__Light;

fn _vgsl_7ed35401__heightAt(p: vec2f) -> f32 {
  return textureSampleLevel(field, samp, p / light.size, 0.0).r;
}

fn _vgsl_7ed35401__softShadow(p: vec2f, h: f32, jitter: f32) -> f32 {
  let toLight = light.position - vec3f(p, h);
  let run = length(toLight.xy);
  if (run < 1.0) {
    return 1.0;
  }
  let dir = toLight.xy / run;
  let rise = toLight.z / run;
  // The lamp's angular radius seen from here: the penumbra cone.
  let spread = light.radius / length(toLight);
  // Past MAX_RELIEF nothing can block the ray any more.
  let reach = min(min(_vgsl_7ed35401__MAX_REACH, run), (_vgsl_7ed35401__MAX_RELIEF - h) / max(rise, 1e-3));
  if (reach <= 1.0) {
    return 1.0;
  }
  var lit = 1.0;
  for (var i = 0; i < _vgsl_7ed35401__SHADOW_STEPS; i++) {
    let s = (f32(i) + jitter) / f32(_vgsl_7ed35401__SHADOW_STEPS);
    // Denser samples near the surface, where contact shadows are sharp.
    let t = 1.0 + reach * s * s;
    let clearance = h + 0.35 + rise * t - _vgsl_7ed35401__heightAt(p + dir * t);
    // Occluders fade out toward the end of the march instead of cutting the shadow off.
    lit = min(lit, clearance / (spread * t) + t * t / (_vgsl_7ed35401__MAX_REACH * _vgsl_7ed35401__MAX_REACH));
  }
  return smoothstep(0.0, 1.0, clamp(lit, 0.0, 1.0));
}

fn _vgsl_7ed35401__occlusion(p: vec2f, h: f32) -> f32 {
  var blocked = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 0.7853982 + 0.39;
    let dir = vec2f(cos(a), sin(a));
    blocked += clamp((_vgsl_7ed35401__heightAt(p + dir * 5.0) - h) / 5.0, 0.0, 1.0) * 0.6;
    blocked += clamp((_vgsl_7ed35401__heightAt(p + dir * 16.0) - h) / 16.0, 0.0, 1.0);
  }
  return clamp(1.0 - blocked / 8.0, 0.0, 1.0);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = uv * light.size;
  let h = _vgsl_7ed35401__heightAt(p);
  // Jitter anchored to the content, so it does not crawl when the canvas moves.
  let noise = _vgsl_78b88733__pcg2d(bitcast<vec2u>(vec2i(floor(p + light.origin))));
  let jitter = f32(noise.x & 0xffffu) / 65535.0;
  let shadow = select(1.0, _vgsl_7ed35401__softShadow(p, h, jitter), light.shadows > 0.5);
  let ao = select(1.0, _vgsl_7ed35401__occlusion(p, h), light.occlusion > 0.5);
  return vec4f(shadow, ao, 0.0, 1.0);
}

// vgsl-module: /app/applet/physical-ui/node_modules/@vgpu/wgsl-std/src/hash/index.wgsl
// Wellons lowbias32: https://github.com/skeeto/hash-prospector
 

 fn _vgsl_78b88733__pcg2d(value: vec2u) -> vec2u {
  // 2D multi-output variant cross-mixes with the LCG multiplier instead of pcg3d's y*z pattern.
  var hashed = value * 1664525u + 1013904223u;
  hashed.x = hashed.x + hashed.y * 1664525u;
  hashed.y = hashed.y + hashed.x * 1664525u;
  hashed = hashed ^ (hashed >> vec2u(16u));
  hashed.x = hashed.x + hashed.y * 1664525u;
  hashed.y = hashed.y + hashed.x * 1664525u;
  hashed = hashed ^ (hashed >> vec2u(16u));
  return hashed;
}

 

 

 

 

 
`, reflection: { bindings: [{ group: 0, binding: 0, name: "field", mangledName: "field", type: { kind: "texture", textureKind: "texture_2d", dimension: "2d", sampleType: { kind: "scalar", name: "f32" } }, kind: "texture", bindingLayout: { kind: "texture", texture: { sampleType: "unfilterable-float", viewDimension: "2d", multisampled: !1 } } }, { group: 0, binding: 1, name: "samp", mangledName: "samp", type: { kind: "sampler", comparison: !1 }, kind: "sampler", bindingLayout: { kind: "sampler", sampler: { type: "filtering" } } }, { group: 0, binding: 2, name: "light", mangledName: "light", type: { kind: "identifier", name: "_vgsl_7ed35401__Light", mangledName: "_vgsl_7ed35401___vgsl_7ed35401__Light" }, kind: "buffer", addressSpace: "uniform", struct: { name: "_vgsl_7ed35401__Light", mangledName: "_vgsl_7ed35401___vgsl_7ed35401__Light", members: [{ name: "position", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } } }, { name: "radius", type: { kind: "scalar", name: "f32" } }, { name: "size", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } } }, { name: "origin", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } } }, { name: "shadows", type: { kind: "scalar", name: "f32" } }, { name: "occlusion", type: { kind: "scalar", name: "f32" } }] }, layout: { name: "light", mangledName: "light", layoutMode: "wgsl-host-shareable-v1", type: { kind: "identifier", name: "_vgsl_7ed35401__Light", mangledName: "_vgsl_7ed35401___vgsl_7ed35401__Light" }, align: 16, size: 48, members: [{ name: "position", offset: 0, align: 16, size: 12, type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, layout: { name: "position", mangledName: "position", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, align: 16, size: 12 } }, { name: "radius", offset: 12, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "radius", mangledName: "radius", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }, { name: "size", offset: 16, align: 8, size: 8, type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, layout: { name: "size", mangledName: "size", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, align: 8, size: 8 } }, { name: "origin", offset: 24, align: 8, size: 8, type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, layout: { name: "origin", mangledName: "origin", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, align: 8, size: 8 } }, { name: "shadows", offset: 32, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "shadows", mangledName: "shadows", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }, { name: "occlusion", offset: 36, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "occlusion", mangledName: "occlusion", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }] }, bindingLayout: { kind: "buffer", buffer: { type: "uniform", hasDynamicOffset: !1, minBindingSize: 48 } } }], entryPoints: [{ name: "fs_main", mangledName: "fs_main", stage: "fragment", bindings: [{ group: 0, binding: 0 }, { group: 0, binding: 1 }, { group: 0, binding: 2 }], samplingPairs: [{ texture: { group: 0, binding: 0 }, sampler: { group: 0, binding: 1 }, mode: "filtering" }] }], overrides: [], featuresRequired: [], aliases: [], structs: [{ name: "_vgsl_7ed35401__Light", mangledName: "_vgsl_7ed35401___vgsl_7ed35401__Light", members: [{ name: "position", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } } }, { name: "radius", type: { kind: "scalar", name: "f32" } }, { name: "size", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } } }, { name: "origin", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } } }, { name: "shadows", type: { kind: "scalar", name: "f32" } }, { name: "occlusion", type: { kind: "scalar", name: "f32" } }] }], hostShareableLayouts: [{ name: "light", mangledName: "light", layoutMode: "wgsl-host-shareable-v1", type: { kind: "identifier", name: "_vgsl_7ed35401__Light", mangledName: "_vgsl_7ed35401___vgsl_7ed35401__Light" }, align: 16, size: 48, members: [{ name: "position", offset: 0, align: 16, size: 12, type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, layout: { name: "position", mangledName: "position", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, align: 16, size: 12 } }, { name: "radius", offset: 12, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "radius", mangledName: "radius", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }, { name: "size", offset: 16, align: 8, size: 8, type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, layout: { name: "size", mangledName: "size", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, align: 8, size: 8 } }, { name: "origin", offset: 24, align: 8, size: 8, type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, layout: { name: "origin", mangledName: "origin", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, align: 8, size: 8 } }, { name: "shadows", offset: 32, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "shadows", mangledName: "shadows", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }, { name: "occlusion", offset: 36, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "occlusion", mangledName: "occlusion", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }] }] }, sourceChecksum: "fnv1a64-utf16le-v1:9b0273acc9a59dd7", producer: "@vgpu/wgsl/prepare-v2", functionExports: [{ name: "pcg2d", resolvedName: "_vgsl_78b88733__pcg2d", parameterNames: ["value"] }] }), Zw = (i) => (i !== null && typeof i == "object" && Object.values(Object.freeze(i)).forEach(Zw), i), bA = /* @__PURE__ */ Zw({ version: 2, wgsl: `// vgsl-module: /app/applet/physical-ui/shade.wgsl
// Pass 3: lights the moulded surface into the canvas at device resolution.
// Normals come from the height field's slope; the lamp is a point light
// (Lambert + Blinn-Phong) dimmed by the soft shadow, the sky is a hemisphere
// dimmed by ambient occlusion, and lit LEDs add their own glow. ACES tone
// mapping, the sRGB transfer and a one-step dither finish it.

      
     

struct _vgsl_257b9ac7__Shade {
  /** Lamp position in canvas CSS px; z is its height above the tabletop. */
  lamp: vec3f,
  power: f32,
  /** Linear lamp colour, brightest channel 1. */
  color: vec3f,
  /** 1 renders the polished highlights, 0 keeps everything matte. */
  gloss: f32,
  /** Field size in CSS px. */
  size: vec2f,
  /** Content-space position of the canvas's top-left corner, to anchor the dither. */
  origin: vec2f,
  dpr: f32,
  exposure: f32,
}

@group(0) @binding(0) var field: texture_2d<f32>;
@group(0) @binding(1) var lighting: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<uniform> shade: _vgsl_257b9ac7__Shade;

const _vgsl_257b9ac7__PLASTIC = vec3f(0.74, 0.71, 0.66);
const _vgsl_257b9ac7__TABLE = vec3f(0.5, 0.47, 0.43);
const _vgsl_257b9ac7__ACCENT = vec3f(0.92, 0.1, 0.014);
const _vgsl_257b9ac7__SKY = vec3f(0.58, 0.62, 0.7);

@fragment fn fs_main(@location(0) uv: vec2f, @builtin(position) position: vec4f) -> @location(0) vec4f {
  let texel = 1.0 / shade.size;
  let here = textureSampleLevel(field, samp, uv, 0.0);
  let left = textureSampleLevel(field, samp, uv - vec2f(texel.x, 0.0), 0.0).r;
  let right = textureSampleLevel(field, samp, uv + vec2f(texel.x, 0.0), 0.0).r;
  let up = textureSampleLevel(field, samp, uv - vec2f(0.0, texel.y), 0.0).r;
  let down = textureSampleLevel(field, samp, uv + vec2f(0.0, texel.y), 0.0).r;
  // Canvas y points down, so the surface normal's y flips with the slope.
  let normal = normalize(vec3f(-(right - left) * 0.5, -(down - up) * 0.5, 1.0));
  // Four bilinear taps around the texel: a tent blur that hides the march's jitter.
  let spread = texel * 0.75;
  let occlusion = 0.25 * (
    textureSampleLevel(lighting, samp, uv + vec2f(-spread.x, -spread.y), 0.0).rg +
    textureSampleLevel(lighting, samp, uv + vec2f(spread.x, -spread.y), 0.0).rg +
    textureSampleLevel(lighting, samp, uv + vec2f(-spread.x, spread.y), 0.0).rg +
    textureSampleLevel(lighting, samp, uv + vec2f(spread.x, spread.y), 0.0).rg);
  let shadow = occlusion.r;
  let ao = occlusion.g;

  let p = vec3f(uv * shade.size, here.r);
  let toLamp = shade.lamp - p;
  let distance = length(toLamp);
  let l = toLamp / distance;
  // Gentle falloff: the lamp is a soft box, not a bare bulb.
  let reach = 1.0 / (1.0 + (distance * distance) / (1100.0 * 1100.0));
  let radiance = shade.color * shade.power * reach;

  let accent = clamp(here.g, 0.0, 1.0);
  let part = smoothstep(0.02, 0.18, here.a);
  let albedo = mix(mix(_vgsl_257b9ac7__TABLE, _vgsl_257b9ac7__PLASTIC, part), _vgsl_257b9ac7__ACCENT, accent);
  let diffuse = albedo * radiance * max(dot(normal, l), 0.0) * shadow;
  let ambient = albedo * _vgsl_257b9ac7__SKY * (0.36 + 0.2 * normal.z) * ao;

  let halfway = normalize(l + vec3f(0.0, 0.0, 1.0));
  let gloss = clamp((here.a - 0.2) / 0.8, 0.0, 1.0) * shade.gloss;
  let shininess = mix(18.0, 140.0, gloss);
  let fresnel = mix(0.025, 0.06, gloss);
  let specular = radiance * shadow * fresnel * (shininess + 8.0) / 8.0 * pow(max(dot(normal, halfway), 0.0), shininess);
  // The satin sheen every moulded part has, even with gloss off.
  let sheen = radiance * shadow * 0.04 * pow(max(dot(normal, halfway), 0.0), 8.0);

  // LEDs are emitters: they keep their brightness whatever exposure the lamp needs.
  let glow = _vgsl_257b9ac7__ACCENT * here.b * 2.4;
  let hdr = (diffuse + ambient + specular + sheen) * shade.exposure + glow;
  var color = _vgsl_dac6246b__linearToSrgb3(_vgsl_dac6246b__tonemapAces(hdr));
  let pixel = floor(position.xy + shade.origin * shade.dpr);
  let noise = _vgsl_78b88733__pcg2d(bitcast<vec2u>(vec2i(pixel)));
  color += ((f32(noise.x & 0xffffu) + f32(noise.y & 0xffffu)) / 65535.0 - 1.0) / 255.0;
  return vec4f(color, 1.0);
}

// vgsl-module: /app/applet/physical-ui/node_modules/@vgpu/wgsl-std/src/color/index.wgsl


 

 

 

 

 fn _vgsl_dac6246b__linearToSrgb(value: f32) -> f32 {
  if (value <= 0.0031308) {
    return value * 12.92;
  }
  return 1.055 * pow(value, 1.0 / 2.4) - 0.055;
}

 fn _vgsl_dac6246b__linearToSrgb3(value: vec3f) -> vec3f {
  return vec3f(_vgsl_dac6246b__linearToSrgb(value.r), _vgsl_dac6246b__linearToSrgb(value.g), _vgsl_dac6246b__linearToSrgb(value.b));
}

 

 fn _vgsl_dac6246b__tonemapAces(value: vec3f) -> vec3f {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((value * (a * value + b)) / (value * (c * value + d) + e), vec3f(0.0), vec3f(1.0));
}

 

 

// vgsl-module: /app/applet/physical-ui/node_modules/@vgpu/wgsl-std/src/hash/index.wgsl
// Wellons lowbias32: https://github.com/skeeto/hash-prospector
 

 fn _vgsl_78b88733__pcg2d(value: vec2u) -> vec2u {
  // 2D multi-output variant cross-mixes with the LCG multiplier instead of pcg3d's y*z pattern.
  var hashed = value * 1664525u + 1013904223u;
  hashed.x = hashed.x + hashed.y * 1664525u;
  hashed.y = hashed.y + hashed.x * 1664525u;
  hashed = hashed ^ (hashed >> vec2u(16u));
  hashed.x = hashed.x + hashed.y * 1664525u;
  hashed.y = hashed.y + hashed.x * 1664525u;
  hashed = hashed ^ (hashed >> vec2u(16u));
  return hashed;
}

 

 

 

 

 
`, reflection: { bindings: [{ group: 0, binding: 0, name: "field", mangledName: "field", type: { kind: "texture", textureKind: "texture_2d", dimension: "2d", sampleType: { kind: "scalar", name: "f32" } }, kind: "texture", bindingLayout: { kind: "texture", texture: { sampleType: "unfilterable-float", viewDimension: "2d", multisampled: !1 } } }, { group: 0, binding: 1, name: "lighting", mangledName: "lighting", type: { kind: "texture", textureKind: "texture_2d", dimension: "2d", sampleType: { kind: "scalar", name: "f32" } }, kind: "texture", bindingLayout: { kind: "texture", texture: { sampleType: "unfilterable-float", viewDimension: "2d", multisampled: !1 } } }, { group: 0, binding: 2, name: "samp", mangledName: "samp", type: { kind: "sampler", comparison: !1 }, kind: "sampler", bindingLayout: { kind: "sampler", sampler: { type: "filtering" } } }, { group: 0, binding: 3, name: "shade", mangledName: "shade", type: { kind: "identifier", name: "_vgsl_257b9ac7__Shade", mangledName: "_vgsl_257b9ac7___vgsl_257b9ac7__Shade" }, kind: "buffer", addressSpace: "uniform", struct: { name: "_vgsl_257b9ac7__Shade", mangledName: "_vgsl_257b9ac7___vgsl_257b9ac7__Shade", members: [{ name: "lamp", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } } }, { name: "power", type: { kind: "scalar", name: "f32" } }, { name: "color", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } } }, { name: "gloss", type: { kind: "scalar", name: "f32" } }, { name: "size", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } } }, { name: "origin", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } } }, { name: "dpr", type: { kind: "scalar", name: "f32" } }, { name: "exposure", type: { kind: "scalar", name: "f32" } }] }, layout: { name: "shade", mangledName: "shade", layoutMode: "wgsl-host-shareable-v1", type: { kind: "identifier", name: "_vgsl_257b9ac7__Shade", mangledName: "_vgsl_257b9ac7___vgsl_257b9ac7__Shade" }, align: 16, size: 64, members: [{ name: "lamp", offset: 0, align: 16, size: 12, type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, layout: { name: "lamp", mangledName: "lamp", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, align: 16, size: 12 } }, { name: "power", offset: 12, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "power", mangledName: "power", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }, { name: "color", offset: 16, align: 16, size: 12, type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, layout: { name: "color", mangledName: "color", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, align: 16, size: 12 } }, { name: "gloss", offset: 28, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "gloss", mangledName: "gloss", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }, { name: "size", offset: 32, align: 8, size: 8, type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, layout: { name: "size", mangledName: "size", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, align: 8, size: 8 } }, { name: "origin", offset: 40, align: 8, size: 8, type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, layout: { name: "origin", mangledName: "origin", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, align: 8, size: 8 } }, { name: "dpr", offset: 48, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "dpr", mangledName: "dpr", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }, { name: "exposure", offset: 52, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "exposure", mangledName: "exposure", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }] }, bindingLayout: { kind: "buffer", buffer: { type: "uniform", hasDynamicOffset: !1, minBindingSize: 64 } } }], entryPoints: [{ name: "fs_main", mangledName: "fs_main", stage: "fragment", bindings: [{ group: 0, binding: 0 }, { group: 0, binding: 1 }, { group: 0, binding: 2 }, { group: 0, binding: 3 }], samplingPairs: [{ texture: { group: 0, binding: 0 }, sampler: { group: 0, binding: 2 }, mode: "filtering" }, { texture: { group: 0, binding: 1 }, sampler: { group: 0, binding: 2 }, mode: "filtering" }] }], overrides: [], featuresRequired: [], aliases: [], structs: [{ name: "_vgsl_257b9ac7__Shade", mangledName: "_vgsl_257b9ac7___vgsl_257b9ac7__Shade", members: [{ name: "lamp", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } } }, { name: "power", type: { kind: "scalar", name: "f32" } }, { name: "color", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } } }, { name: "gloss", type: { kind: "scalar", name: "f32" } }, { name: "size", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } } }, { name: "origin", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } } }, { name: "dpr", type: { kind: "scalar", name: "f32" } }, { name: "exposure", type: { kind: "scalar", name: "f32" } }] }], hostShareableLayouts: [{ name: "shade", mangledName: "shade", layoutMode: "wgsl-host-shareable-v1", type: { kind: "identifier", name: "_vgsl_257b9ac7__Shade", mangledName: "_vgsl_257b9ac7___vgsl_257b9ac7__Shade" }, align: 16, size: 64, members: [{ name: "lamp", offset: 0, align: 16, size: 12, type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, layout: { name: "lamp", mangledName: "lamp", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, align: 16, size: 12 } }, { name: "power", offset: 12, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "power", mangledName: "power", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }, { name: "color", offset: 16, align: 16, size: 12, type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, layout: { name: "color", mangledName: "color", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 3, element: { kind: "scalar", name: "f32" } }, align: 16, size: 12 } }, { name: "gloss", offset: 28, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "gloss", mangledName: "gloss", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }, { name: "size", offset: 32, align: 8, size: 8, type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, layout: { name: "size", mangledName: "size", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, align: 8, size: 8 } }, { name: "origin", offset: 40, align: 8, size: 8, type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, layout: { name: "origin", mangledName: "origin", layoutMode: "wgsl-host-shareable-v1", type: { kind: "vector", width: 2, element: { kind: "scalar", name: "f32" } }, align: 8, size: 8 } }, { name: "dpr", offset: 48, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "dpr", mangledName: "dpr", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }, { name: "exposure", offset: 52, align: 4, size: 4, type: { kind: "scalar", name: "f32" }, layout: { name: "exposure", mangledName: "exposure", layoutMode: "wgsl-host-shareable-v1", type: { kind: "scalar", name: "f32" }, align: 4, size: 4 } }] }] }, sourceChecksum: "fnv1a64-utf16le-v1:2a45d069c27ae72a", producer: "@vgpu/wgsl/prepare-v2", functionExports: [{ name: "linearToSrgb", resolvedName: "_vgsl_dac6246b__linearToSrgb", parameterNames: ["value"] }, { name: "linearToSrgb3", resolvedName: "_vgsl_dac6246b__linearToSrgb3", parameterNames: ["value"] }, { name: "tonemapAces", resolvedName: "_vgsl_dac6246b__tonemapAces", parameterNames: ["value"] }, { name: "pcg2d", resolvedName: "_vgsl_78b88733__pcg2d", parameterNames: ["value"] }] }), ub = [0, 0, 0, 0], ob = 70;
function cb(i, n) {
  const l = Math.max(n, 1e-3);
  return [Math.max(1, Math.round(i[0] / l)), Math.max(1, Math.round(i[1] / l))];
}
function wA(i, n, l) {
  let s = l, c = cb(n, l);
  const f = nA(i, Xh * c_, "read"), d = lb(i, { size: c, format: "rgba16float", label: "physical-ui-field" }), m = lb(i, { size: c, format: "rg16float", label: "physical-ui-occlusion" }), v = p3(i, {
    minFilter: "linear",
    magFilter: "linear",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge"
  }), w = {
    field: sh(i, yA, {
      label: "physical-ui-field",
      set: { surfaces: f, scene: { size: c, count: 0, depth: 1 } }
    }),
    occlusion: sh(i, vA, {
      label: "physical-ui-occlusion",
      set: {
        field: d,
        samp: v,
        light: { position: [c[0] / 2, 0, 400], radius: ob, size: c, origin: [0, 0], shadows: 1, occlusion: 1 }
      }
    }),
    shade: sh(i, bA, {
      label: "physical-ui-shade",
      set: {
        field: d,
        lighting: m,
        samp: v,
        shade: {
          lamp: [c[0] / 2, 0, 400],
          power: 1,
          color: [1, 1, 1],
          gloss: 1,
          size: c,
          origin: [0, 0],
          dpr: l,
          exposure: 1
        }
      }
    })
  };
  return {
    resize(b, y) {
      s = y, c = cb(b, y), d.resize(c), m.resize(c);
    },
    update(b) {
      f.write(b.surfaces), w.field.set({ scene: { size: c, count: b.count, depth: b.depth } }), w.occlusion.set({
        light: {
          position: b.lamp,
          // Higher lamps cast shorter, softer-looking shadows; keep the penumbra steady.
          radius: ob,
          size: c,
          origin: b.origin,
          shadows: b.shadows ? 1 : 0,
          occlusion: b.occlusion ? 1 : 0
        }
      }), w.shade.set({
        shade: {
          lamp: b.lamp,
          power: b.power,
          color: b.color,
          gloss: b.gloss ? 1 : 0,
          size: c,
          origin: b.origin,
          dpr: s,
          exposure: b.exposure
        }
      });
    },
    encode(b, y) {
      b.pass({ target: d, clear: ub }, w.field), b.pass({ target: m, clear: ub }, w.occlusion), b.pass({ target: y, clear: [0, 0, 0, 1] }, w.shade);
    },
    async prewarm(b) {
      await Promise.all([
        w.field.compile(d),
        w.occlusion.compile(m),
        w.shade.compile({ colors: [b.format] })
      ]);
    }
  };
}
const Pw = { x: 0, y: 0, width: 0, height: 0 };
class SA {
  constructor(n, l, s, c) {
    q(this, "state", { hover: 0, press: 0, value: 0, active: 0 });
    /** Box in canvas CSS px for the current frame. */
    q(this, "rect", Pw);
    /** Box relative to the scrolled content, refreshed on layout changes. */
    q(this, "content", null);
    q(this, "done", !1);
    this.tracked = n, this.kind = l, this.control = s, this.release = c;
  }
  get element() {
    return this.tracked.el;
  }
  get destroyed() {
    return this.done;
  }
  destroy() {
    this.done || (this.done = !0, this.release(this), this.tracked.destroy());
  }
}
class _A {
  /** `content` is the canvas's containing block: the element that scrolls with the page. */
  constructor(n) {
    q(this, "dc", null);
    q(this, "bindings", /* @__PURE__ */ new Set());
    q(this, "observer");
    q(this, "offFrame", null);
    q(this, "scrollY", 0);
    q(this, "done", !1);
    /** Content-space y of the canvas's top edge in the current frame. */
    q(this, "canvasTop", 0);
    this.content = n, this.observer = new ResizeObserver(() => this.measure()), this.observer.observe(n);
  }
  get destroyed() {
    return this.done;
  }
  get surfaces() {
    return this.bindings;
  }
  attach(n) {
    if (this.done) throw new Error("SurfaceProjector has been destroyed.");
    if (this.dc && this.dc !== n) throw new Error("SurfaceProjector is attached to another DynamicCanvas.");
    this.dc || (this.dc = n, this.offFrame = n.on("frame", (l) => {
      this.scrollY = l;
    }));
  }
  bind(n, l) {
    if (this.done) throw new Error("SurfaceProjector has been destroyed.");
    const { kind: s, control: c } = l, f = n.el;
    if (!f) throw new Error("Track a mounted element.");
    const d = new SA(n, s, c, (m) => {
      this.bindings.delete(m), m.element && this.observer.unobserve(m.element);
    });
    return this.bindings.add(d), this.observer.observe(f), d;
  }
  /** Re-measure every host now, e.g. after fonts load. */
  measure() {
    var l;
    if (this.done || !this.bindings.size) return;
    const n = this.content.getBoundingClientRect();
    for (const s of this.bindings) {
      const c = (l = s.element) == null ? void 0 : l.getBoundingClientRect();
      s.content = c && c.width > 0 && c.height > 0 ? { x: c.left - n.left, y: c.top - n.top, width: c.width, height: c.height } : null;
    }
  }
  update() {
    const n = this.dc;
    if (!(this.done || !n)) {
      this.canvasTop = this.scrollY + n.geometry.canvas.top;
      for (const l of this.bindings) {
        const s = l.content;
        l.rect = s ? { x: s.x, y: s.y - this.canvasTop, width: s.width, height: s.height } : Pw;
      }
    }
  }
  destroy() {
    var n;
    if (!this.done) {
      this.done = !0, (n = this.offFrame) == null || n.call(this), this.offFrame = null, this.observer.disconnect();
      for (const l of [...this.bindings]) l.destroy();
      this.dc = null;
    }
  }
}
const xA = 0.25, EA = /* @__PURE__ */ new Set(["temperature", "height", "intensity", "depth"]), TA = /* @__PURE__ */ new Set(["shadows", "occlusion", "gloss", "follow"]);
function Eo(i = 0) {
  return { value: i, velocity: 0 };
}
function zA(i, n, l) {
  if (!n) return { value: 0, active: 0 };
  if ((i === "slider" || i === "knob") && EA.has(n))
    return { value: l[n], active: 0 };
  if (i === "switch" && TA.has(n)) {
    const s = l[n] ? 1 : 0;
    return { value: s, active: s };
  }
  return i === "key" ? { value: 0, active: l.preset === n ? 1 : 0 } : { value: 0, active: 0 };
}
function AA(i) {
  try {
    i();
  } catch {
  }
}
function MA({ canvas: i, scroller: n, content: l, store: s, onError: c }) {
  let f = !1, d, m, v, w, b, y, x, O, D = !1;
  const j = new Float32Array(Xh * Ih), G = /* @__PURE__ */ new WeakMap(), X = { x: 0, y: 0, z: Yh(s.getState().height), placed: !1 }, P = {
    temperature: s.getState().temperature,
    intensity: s.getState().intensity,
    depth: s.getState().depth
  };
  let de = 0, ue = null, Ee = null, Me = null, se = null;
  const pe = (V) => {
    var Z;
    const F = ((Z = V == null ? void 0 : V.closest) == null ? void 0 : Z.call(V, "[data-surface]")) ?? null;
    return F && F.dataset.surface !== "panel" && n.contains(F) ? F : null;
  }, tt = (V) => {
    if (V.pointerType === "touch") {
      Ee = null;
      return;
    }
    const F = n.getBoundingClientRect();
    ue = { x: V.clientX - F.left, y: V.clientY - F.top, clientX: V.clientX, clientY: V.clientY }, Ee = pe(V.target);
  }, ot = () => {
    !ue || typeof document.elementFromPoint != "function" || (Ee = pe(document.elementFromPoint(ue.clientX, ue.clientY)));
  }, nt = () => {
    ue = null, Ee = null;
  }, Je = (V) => {
    Me = pe(V.target), V.pointerType !== "touch" && tt(V);
  }, it = () => {
    Me = null;
  }, Vt = (V) => {
    if (V.repeat || V.key !== " " && V.key !== "Enter") return;
    const F = pe(V.target);
    F && (F.dataset.surface === "key" || F.dataset.surface === "switch") && (se = F);
  }, Ge = () => {
    se = null;
  }, Q = () => {
    se = null;
  }, le = () => {
    D = (O == null ? void 0 : O.matches) ?? !1;
  }, re = (V) => D ? oA(V) : V, _e = () => {
    const V = typeof document > "u" ? null : document.activeElement;
    if (!V || !n.contains(V) || !V.matches(":focus-visible")) return;
    const F = V.closest("[data-surface]");
    for (const Z of (b == null ? void 0 : b.surfaces) ?? []) if (Z.element === F) return Z;
  }, ye = (V, F) => {
    for (const Z of (b == null ? void 0 : b.surfaces) ?? []) {
      let B = G.get(Z);
      const ee = zA(Z.kind, Z.control, V);
      B || (B = { hover: Eo(), press: Eo(), value: Eo(ee.value), active: Eo(ee.active) }, G.set(Z, B));
      const $e = Z.element, { state: Bt } = Z;
      Bt.hover = xo(B.hover, $e === Ee ? 1 : 0, F, re(sb)), Bt.press = xo(B.press, $e === Me || $e === se ? 1 : 0, F, re(lA)), Bt.value = xo(B.value, ee.value, F, re(Z.kind === "switch" ? sA : uA)), Bt.active = xo(B.active, ee.active, F, re(sb));
    }
  }, yt = (V, F, Z) => {
    const { width: B, height: ee } = Z, $e = _e();
    !ue && !Ee && !Me && !se && !$e && (de += F * (D ? 0.06 : 0.16));
    const Bt = de;
    let Zt = B * (0.5 + 0.36 * Math.cos(Bt)), bt = Z.top + ee * (0.3 + 0.16 * Math.sin(Bt * 1.6)), Ye = 0.8;
    V.follow && ue ? (Zt = ue.x, bt = Z.top + ue.y, Ye = 0.07) : $e && $e.rect.width > 0 && (Zt = $e.rect.x + $e.rect.width * 0.3, bt = $e.rect.y - 40, Ye = 0.25), X.placed || (X.x = Zt, X.y = bt, X.placed = !0), X.x = Yr(X.x, Zt, F, Ye), X.y = Yr(X.y, bt, F, Ye), X.z = Yr(X.z, Yh(V.height), F, 0.12), P.temperature = Yr(P.temperature, V.temperature, F, 0.12), P.intensity = Yr(P.intensity, V.intensity, F, 0.12), P.depth = Yr(P.depth, V.depth, F, 0.12);
  }, vt = (V) => {
    if (f || !d || !m || !v || !w || !b) return;
    const F = Math.min(Math.max(Cz(d).deltaTime, 0), 0.05);
    w.update();
    const Z = s.getState();
    ye(Z, F), yt(Z, F, w.geometry.clip);
    const B = p_(j, b.surfaces);
    v.update({
      surfaces: j,
      count: B,
      lamp: [X.x, X.y, X.z],
      color: dA(oh(P.temperature)),
      power: pA(P.intensity),
      exposure: mA(X.z),
      depth: gA(P.depth),
      shadows: Z.shadows,
      occlusion: Z.occlusion,
      gloss: Z.gloss,
      origin: [0, b.canvasTop]
    }), v.encode(V, m);
  }, Ot = () => {
    if (w) {
      for (const V of l.querySelectorAll("[data-surface]")) {
        const F = V.dataset.surface;
        if (!g_(F)) continue;
        const Z = { kind: F, control: V.dataset.control };
        w.track(V, Z);
      }
      b == null || b.measure();
    }
  }, g = () => {
    if (!f) {
      f = !0;
      for (const V of [
        () => x == null ? void 0 : x(),
        () => y == null ? void 0 : y.stop(),
        () => O == null ? void 0 : O.removeEventListener("change", le),
        () => {
          n.removeEventListener("pointermove", tt), n.removeEventListener("pointerdown", Je), n.removeEventListener("pointerleave", nt), n.removeEventListener("keydown", Vt), n.removeEventListener("keyup", Ge), n.removeEventListener("focusout", Q), n.removeEventListener("scroll", ot);
        },
        () => {
          window.removeEventListener("pointerup", it), window.removeEventListener("pointercancel", it);
        },
        // Restores the canvas styles PortalGL owned and releases its trackers.
        () => w == null ? void 0 : w.destroy(),
        () => d == null ? void 0 : d.dispose()
      ])
        AA(V);
    }
  }, E = (V) => {
    if (f) return;
    const F = V instanceof Error ? V : new Error(String(V || "WebGPU runtime error"));
    g(), c == null || c(F);
  };
  return { ready: (async () => {
    var Z;
    if (typeof navigator > "u" || !("gpu" in navigator) || !navigator.gpu)
      throw new Error("WebGPU (navigator.gpu) is not available in this WebView.");
    const V = await rA();
    if (f) {
      V.dispose();
      return;
    }
    if (d = V, x = V.onError((B) => E(B)), V.lost.then((B) => {
      f || E(new Error((B == null ? void 0 : B.message) || "WebGPU device lost."));
    }), w = new Y_({
      canvas: i,
      padding: xA,
      defaultMode: "absolute",
      scrollGetter: () => n.scrollTop,
      scrollListener: (B) => (n.addEventListener("scroll", B, { passive: !0 }), () => n.removeEventListener("scroll", B)),
      viewportGetter: () => ({ width: n.clientWidth, height: n.clientHeight }),
      viewportListener: (B, ee) => {
        const $e = new ResizeObserver(() => ee());
        return $e.observe(n), () => $e.disconnect();
      }
    }), b = new _A(l), w.setProjector(b), m = IT(d, i, { dpr: [1, 2] }), v = wA(d, m.size, m.dpr), await v.prewarm(m), f) return;
    const F = v;
    m.onResize(({ width: B, height: ee, dpr: $e }) => F.resize([B, ee], $e)), Ot(), (Z = document.fonts) == null || Z.ready.then(() => {
      f || b == null || b.measure();
    }), O = typeof window.matchMedia == "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : void 0, D = (O == null ? void 0 : O.matches) ?? !1, O == null || O.addEventListener("change", le), n.addEventListener("pointermove", tt), n.addEventListener("pointerdown", Je), n.addEventListener("pointerleave", nt), n.addEventListener("keydown", Vt), n.addEventListener("keyup", Ge), n.addEventListener("focusout", Q), n.addEventListener("scroll", ot, { passive: !0 }), window.addEventListener("pointerup", it), window.addEventListener("pointercancel", it), y = Vz(d, vt);
  })().catch((V) => {
    const F = !f;
    if (g(), F) throw V;
  }), dispose: g };
}
function NA({ onStatusChange: i } = {}) {
  const n = kt.useRef(null), l = kt.useRef(null), s = kt.useRef(null), [c] = kt.useState(s_), [f, d] = kt.useState("initializing"), [m, v] = kt.useState(null);
  return kt.useEffect(() => {
    const w = s.current, b = n.current, y = l.current;
    if (!w || !b || !y) return;
    let x = !0;
    const O = (j) => {
      if (!x) return;
      const G = j instanceof Error ? j.message : String(j || "WebGPU unavailable");
      d("unsupported"), v(G), i == null || i({ state: "unsupported", message: G });
    }, D = MA({ canvas: w, scroller: b, content: y, store: c, onError: O });
    return D.ready.then(
      () => {
        x && (d("ready"), v(null), i == null || i({ state: "ready" }));
      },
      O
    ), () => {
      x = !1, D.dispose();
    };
  }, [c, i]), /* @__PURE__ */ ie.jsx("div", { "data-webgpu": f, className: "relative h-full w-full overflow-hidden bg-[#cdc8c1]", children: /* @__PURE__ */ ie.jsxs("div", { ref: n, className: "absolute inset-0 overflow-x-hidden overflow-y-auto", children: [
    f === "unsupported" && /* @__PURE__ */ ie.jsx("div", { className: "mx-auto mt-3 max-w-[600px] px-4 sm:px-8", children: /* @__PURE__ */ ie.jsxs("div", { className: "rounded-[16px] border border-[#b5aea5] bg-[#d8d2cb] px-4 py-2.5 text-[12px] text-[#45413b] shadow-sm", children: [
      /* @__PURE__ */ ie.jsx("strong", { children: "WebGPU tidak aktif di WebView perangkat ini." }),
      " Menampilkan kontrol Physical UI dalam mode fallback.",
      m ? /* @__PURE__ */ ie.jsx("span", { className: "block opacity-75", children: m }) : null
    ] }) }),
    /* @__PURE__ */ ie.jsxs("div", { ref: l, className: "relative min-h-full [overflow:clip]", children: [
      /* @__PURE__ */ ie.jsx("canvas", { ref: s, "aria-hidden": "true", className: "pointer-events-none absolute top-0 left-0 block w-full" }),
      /* @__PURE__ */ ie.jsx(__, { store: c })
    ] })
  ] }) });
}
function CA(i, n) {
  var c;
  let l = !1, s = r_.createRoot(i);
  return (c = n == null ? void 0 : n.onStatusChange) == null || c.call(n, { state: "initializing" }), s.render(
    /* @__PURE__ */ ie.jsx(kt.StrictMode, { children: /* @__PURE__ */ ie.jsx(NA, { onStatusChange: n == null ? void 0 : n.onStatusChange }) })
  ), {
    unmount() {
      if (!l) {
        l = !0;
        try {
          s == null || s.unmount();
        } finally {
          s = null;
        }
      }
    }
  };
}
export {
  CA as mountPhysicalUi
};
