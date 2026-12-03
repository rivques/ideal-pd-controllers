%[text] # Initial math work
%[text] going to start working through the equations and see what falls out.
%[text] Goal: Given a mass-spring-damper system governed by $m\\ddot{x} +c\\dot{x} +\\mathit{kx}=F\\left(x,\\bar{x} \\right)${"editStyle":"visual"}, where $F\\left(x,\\bar{\\;x} \\right)${"editStyle":"visual"} is a PDF controller $F\\left(x,\\bar{x} \\right)=k\_f \\bar{x} +k\_p e+k\_d \\dot{e}${"editStyle":"visual"} (and $e${"editStyle":"visual"} is the error $\\bar{x} -x${"editStyle":"visual"}), find $k\_f${"editStyle":"visual"}, $k\_p${"editStyle":"visual"}, and $k\_d${"editStyle":"visual"} that result in the most responsive controller.
%[text] ok question: what does "most responsive controller" mean? it means "critically damped" in the controls sense, but idk if that maps to "critically damped" like $\\zeta =1${"editStyle":"visual"}. but maybe that's what I should go for? first steps are probably the same no matter what tho, and $k\_f${"editStyle":"visual"} shouldn't depend on that, since it's the equilibrium force.
%[text] step 1: expand everything out
%[text] $\\begin{array}{l}\nm\\ddot{x} +c\\dot{x} +\\mathit{kx}=F\\left(x,\\bar{x} \\right)\\\\\nF\\left(x,\\bar{x} \\right)=k\_f \\bar{x} +k\_p e+k\_d \\dot{e} \\\\\ne=\\bar{x} -x\\\\\n\\dot{e} =-\\dot{x} \\;\\mathrm{assuming}\\;\\mathrm{constant}\\;\\mathrm{setpoint}\n\\end{array}${"editStyle":"visual"}
%[text] $\\begin{array}{l}\nm\\ddot{x} +c\\dot{x} +\\mathit{kx}=k\_f \\bar{x} +k\_p \\bar{x} -k\_p x-k\_d \\dot{x} \\\\\nm\\ddot{x} +\\left(c+k\_d \\right)\\dot{x} +\\left(k+k\_p \\right)x=k\_f \\bar{x} +k\_p \\bar{x} \n\\end{array}${"editStyle":"visual"}
%[text] that's... neater than I expected. we basically end up with two new effective $c${"editStyle":"visual"} and $k${"editStyle":"visual"} against a constant force:
%[text] $\\begin{array}{l}\nm\\ddot{x} +c\_{\\mathrm{eff}} \\dot{x} +k\_{\\mathrm{eff}} x=F\_{\\mathrm{const}} \\\\\nc\_{\\mathrm{eff}} =c+k\_d \\\\\nk\_{\\mathrm{eff}} =k+k\_p \\\\\nF\_{\\mathrm{const}} =k\_f \\bar{x} +k\_p \\bar{x} \n\\end{array}${"editStyle":"visual"}
%[text] now we can analyze this for its equilibrium:
%[text] $\\begin{array}{l}\n\\ddot{x} =\\dot{x} =0\\\\\nk\_{\\mathrm{eff}} x^\* =F\_{\\mathrm{const}} \\\\\n{\\mathit{kx}}^\* +k\_p x^\* =k\_f \\bar{x} +k\_p \\bar{x} \n\\end{array}${"editStyle":"visual"}
%[text] and we can set the equilibrium to be the setpoint:
%[text] $\\begin{array}{l}\nx^\* =\\bar{x} \\\\\nk\\bar{x} +k\_p \\bar{x} =k\_f \\bar{x} +k\_p \\bar{x} \n\\end{array}${"editStyle":"visual"}
%[text] which very neatly leaves:
%[text] $k\_f =k${"editStyle":"visual"}
%[text] In other words, our feedforward constant should be the spring constant, assuming spring force is 0 at x=0. This makes sense!
%[text] Now for the harder part: figuring out the P and D gains. Operating under the assumption that what we want is a critically damped effective system, let's set $\\zeta =1${"editStyle":"visual"}:
%[text] $\\zeta =\\frac{c\_{\\mathrm{eff}} }{2\\sqrt{{\\mathit{mk}}\_{\\mathrm{eff}} }}=1${"editStyle":"visual"}
%[text] $m${"editStyle":"visual"} is a property of the system, which leaves one equation with two unknowns. What's another equation we could bring in? The natural frequency is the obvious property, but I don't know what to set it to. Maybe it's a matter of just figuring out how much force our actuator can provide? We can at least solve this to find the relationship between $k\_p${"editStyle":"visual"} and $k\_d${"editStyle":"visual"}:
%[text] $\\begin{array}{l}\nc\_{\\mathrm{eff}} =c+k\_d \\\\\nk\_{\\mathrm{eff}} =k+k\_p \\\\\n\\frac{c+k\_d }{2\\sqrt{m\\left(k+k\_p \\right)}}=1\\\\\nk\_d =2\\sqrt{m\\left(k+k\_p \\right)}-c\n\\end{array}${"editStyle":"visual"}
%[text] That's a fairly nontrivial relationship. I *think* this is as far as we can go with these objectives, though - selecting $k\_p${"editStyle":"visual"} would be an engineering decision revolving around response time versus max actuation force.
%[text] ...well, we *could* calculate the relationship between the time constant/time to converge and $k\_p${"editStyle":"visual"}, i guess...
%[text] step 1. what is the time constant again?

%[appendix]{"version":"1.0"}
%---
%[metadata:view]
%   data: {"layout":"onright"}
%---
