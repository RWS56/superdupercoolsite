(function () {
    var svg = document.querySelector('.scaffold');
    var rects = svg.querySelectorAll('.block');
    var started = false;

    rects.forEach(function (r) {
      r.addEventListener('click', start);
    });

    function start() {
      if (started || !window.Matter) return;
      started = true;

      var M = Matter;
      var Engine = M.Engine, Bodies = M.Bodies, Composite = M.Composite,
          Mouse = M.Mouse, MouseConstraint = M.MouseConstraint, Events = M.Events;

      var SVGNS = 'http://www.w3.org/2000/svg';
      var engine = Engine.create();
      engine.gravity.y = 1.2;
      engine.positionIterations = 8;
      engine.velocityIterations = 6;
      var world = engine.world;

      // Measure the SVG so blocks keep their exact on-screen size
      var box = svg.getBoundingClientRect();
      var scale = box.width / 120;
      var sw = 3 * scale; // stroke width in px

      var pieces = [];
      rects.forEach(function (r) {
        var b = r.getBoundingClientRect(); // includes current float animation offset
        var cx = b.left + b.width / 2;
        var cy = b.top + b.height / 2;
        var w = parseFloat(r.getAttribute('width')) * scale;
        var h = parseFloat(r.getAttribute('height')) * scale;
        var rx = parseFloat(r.getAttribute('rx') || 0) * scale;
        var W = w + sw, H = h + sw;

        // DOM clone of the block, drawn identically to the original rect
        var el = document.createElement('div');
        el.className = 'piece';
        el.style.width = W + 'px';
        el.style.height = H + 'px';
        var op = r.getAttribute('opacity');
        if (op) el.style.opacity = op;

        var s = document.createElementNS(SVGNS, 'svg');
        s.setAttribute('width', W);
        s.setAttribute('height', H);
        s.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
        s.setAttribute('fill', 'none');
        s.setAttribute('stroke', 'currentColor');
        s.setAttribute('stroke-width', sw);
        s.setAttribute('stroke-linejoin', 'round');
        var rr = document.createElementNS(SVGNS, 'rect');
        rr.setAttribute('x', sw / 2);
        rr.setAttribute('y', sw / 2);
        rr.setAttribute('width', w);
        rr.setAttribute('height', h);
        rr.setAttribute('rx', rx);
        var da = r.getAttribute('stroke-dasharray');
        if (da) {
          var parts = da.split(/[\s,]+/).map(function (n) { return parseFloat(n) * scale; });
          rr.setAttribute('stroke-dasharray', parts.join(' '));
        }
        s.appendChild(rr);
        el.appendChild(s);
        document.body.appendChild(el);

        var body = Bodies.rectangle(cx, cy, W, H, {
          chamfer: { radius: Math.max(1, rx) },
          restitution: 0.25,
          friction: 0.6,
          frictionAir: 0.006,
          density: 0.002
        });
        // tiny nudge so the stack topples naturally instead of balancing
        M.Body.setVelocity(body, { x: (Math.random() - 0.5) * 3, y: -Math.random() * 2 });
        M.Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.12);

        pieces.push({ body: body, el: el, W: W, H: H });
        Composite.add(world, body);
      });

      // Swap the original SVG out (keep its layout space so the text doesn't jump)
      svg.style.visibility = 'hidden';
      svg.style.pointerEvents = 'none';
      document.body.classList.add('physics');

      // Walls: floor, ceiling, left, right
      var walls = [];
      var T = 400;
      function buildWalls() {
        walls.forEach(function (w) { Composite.remove(world, w); });
        var vw = window.innerWidth, vh = window.innerHeight;
        var opts = { isStatic: true, friction: 0.6, restitution: 0.2 };
        walls = [
          Bodies.rectangle(vw / 2, vh + T / 2, vw + T * 2, T, opts),
          Bodies.rectangle(vw / 2, -T / 2, vw + T * 2, T, opts),
          Bodies.rectangle(-T / 2, vh / 2, T, vh * 3, opts),
          Bodies.rectangle(vw + T / 2, vh / 2, T, vh * 3, opts)
        ];
        Composite.add(world, walls);
        // rescue anything pushed outside by a resize
        pieces.forEach(function (p) {
          var pos = p.body.position;
          var x = Math.min(Math.max(pos.x, p.W), vw - p.W);
          var y = Math.min(Math.max(pos.y, p.H), vh - p.H);
          if (x !== pos.x || y !== pos.y) M.Body.setPosition(p.body, { x: x, y: y });
        });
      }
      buildWalls();
      window.addEventListener('resize', buildWalls);

      // Elastic-rope dragging
      var mouse = Mouse.create(document.body);
      // Matter's wheel handlers call preventDefault; not needed here
      ['wheel', 'mousewheel', 'DOMMouseScroll'].forEach(function (n) {
        mouse.element.removeEventListener(n, mouse.mousewheel);
      });
      var mc = MouseConstraint.create(engine, {
        mouse: mouse,
        constraint: { stiffness: 0.0035, damping: 0.08, render: { visible: false } }
      });
      Composite.add(world, mc);

      // Rope visual
      var ropeSvg = document.createElementNS(SVGNS, 'svg');
      ropeSvg.id = 'rope';
      var line = document.createElementNS(SVGNS, 'line');
      line.setAttribute('stroke', 'currentColor');
      line.setAttribute('stroke-width', '2');
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('stroke-dasharray', '1 6');
      line.setAttribute('visibility', 'hidden');
      var dot = document.createElementNS(SVGNS, 'circle');
      dot.setAttribute('r', '4');
      dot.setAttribute('fill', 'currentColor');
      dot.setAttribute('visibility', 'hidden');
      ropeSvg.appendChild(line);
      ropeSvg.appendChild(dot);
      document.body.appendChild(ropeSvg);

      var grabbed = null, localAnchor = null;
      Events.on(mc, 'startdrag', function (e) {
        grabbed = e.body;
        var dx = mouse.position.x - grabbed.position.x;
        var dy = mouse.position.y - grabbed.position.y;
        var c = Math.cos(-grabbed.angle), s = Math.sin(-grabbed.angle);
        localAnchor = { x: dx * c - dy * s, y: dx * s + dy * c };
        document.body.classList.add('dragging');
        line.setAttribute('visibility', 'visible');
        dot.setAttribute('visibility', 'visible');
      });
      Events.on(mc, 'enddrag', function () {
        grabbed = null;
        document.body.classList.remove('dragging');
        line.setAttribute('visibility', 'hidden');
        dot.setAttribute('visibility', 'hidden');
      });

      function render() {
        pieces.forEach(function (p) {
          var b = p.body;
          p.el.style.transform =
            'translate(' + (b.position.x - p.W / 2) + 'px,' + (b.position.y - p.H / 2) + 'px) rotate(' + b.angle + 'rad)';
        });
        if (grabbed) {
          var c = Math.cos(grabbed.angle), s = Math.sin(grabbed.angle);
          var ax = grabbed.position.x + localAnchor.x * c - localAnchor.y * s;
          var ay = grabbed.position.y + localAnchor.x * s + localAnchor.y * c;
          line.setAttribute('x1', ax);
          line.setAttribute('y1', ay);
          line.setAttribute('x2', mouse.position.x);
          line.setAttribute('y2', mouse.position.y);
          dot.setAttribute('cx', mouse.position.x);
          dot.setAttribute('cy', mouse.position.y);
        }
      }

      // Fixed-timestep loop for stable stacking
      var STEP = 1000 / 60, acc = 0, last = performance.now();
      function tick(now) {
        acc += Math.min(now - last, 100);
        last = now;
        while (acc >= STEP) { Engine.update(engine, STEP); acc -= STEP; }
        render();
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }
  })();