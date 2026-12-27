# Quantum Tools

A quantum circuit simulator that runs in your browser. Drag in gates and watch the quantum state change.

**[Open the live demo](https://seolwon64.github.io/quantumtools/)** (no install, no account)

![Building a Bell state: the Bloch arrow shrinks to the center when the qubits become entangled](docs/images/bell.gif)

*A Bell state, step by step. Once the two qubits are entangled, neither has a direction of its own, so the arrow shrinks to the center. [Try this circuit](https://seolwon64.github.io/quantumtools/#c=eyJ2IjoyLCJuIjoyLCJwIjpbeyJjIjowLCJnIjoiSCIsInRnIjpbMF19LHsiYyI6MSwiZyI6IlgiLCJ0ZyI6WzFdLCJ4IjpbMF19XX0)*

## Why I built it

The circuit tools I tried were hard to use, hid a lot of information, or assumed terms a beginner does not know.
I wanted one that starts from the basics, shows more, and is easy for anyone to use.

## Features

- **Circuit editor:** drag and drop, controlled gates, undo and redo, up to 6 qubits
- **State views:** Bloch sphere, Q-sphere, state vector, probabilities, reduced density matrix
- **Measurement:** repeated shots, mid-circuit measurement, gates conditioned on a classical bit
- **Examples:** 11 ready-made circuits, including Grover search, QFT and teleportation
- **Export and share:** Qiskit code, editable OpenQASM 2.0, and a link that contains the whole circuit

## Physics

- **Entangled qubits:** the Bloch arrow comes from the reduced density matrix, so its length shows how mixed that qubit is.
- **Measurement:** if gates follow a measurement, every run collapses the state at random, and the chart combines 1,024 runs by default.
- **Qubit order:** q0 is the rightmost bit, the same as in Qiskit.

## A result that surprised me

- **The surprise:** two H gates in a row cancel out, so the qubit [always returns to 0](https://seolwon64.github.io/quantumtools/#c=eyJ2IjoyLCJuIjoyLCJwIjpbeyJjIjowLCJnIjoiSCIsInRnIjpbMF19LHsiYyI6MSwiZyI6IkgiLCJ0ZyI6WzBdfV19). Measure it between them, and the [second result becomes 50/50](https://seolwon64.github.io/quantumtools/#c=eyJ2IjoyLCJuIjoyLCJwIjpbeyJjIjowLCJnIjoiSCIsInRnIjpbMF19LHsiYyI6MSwiZyI6Ik1FQVNVUkUiLCJ0ZyI6WzBdLCJwIjp7ImNiIjowfX0seyJjIjoyLCJnIjoiSCIsInRnIjpbMF19LHsiYyI6MywiZyI6Ik1FQVNVUkUiLCJ0ZyI6WzBdLCJwIjp7ImNiIjoxfX1dfQ).
- **What it changed:** my first version could not run this circuit, so I added a mode that really collapses the state.

## Verification

- **Tests:** 414 automated tests run before every deployment, and a failure blocks it. Run them with `node --test`.
- **Qiskit:** all 11 examples give the same results in Qiskit 2.6, with teleportation compared by sampling.

## Limitations

- Results are ideal: there is no hardware noise model yet, only the random variation of repeated shots.
- Circuits are limited to 6 qubits and 12 columns, editing needs a mouse, and Qiskit cannot read RYY in exported QASM.

## About

I am Seolwon Lee. I studied computer science, am moving into physics, and built this quantum computing simulator during military service in South Korea.

I made the decisions on features, design and behavior. The code was written, reviewed and debugged with Claude Code.

Built with plain JavaScript and Three.js, with no build step. Technical notes are in [docs](docs). [MIT License](LICENSE).
