<?php

function conectar(): PDO
{
    static $pdo = null;       // se reutiliza la misma conexión en toda la petición
    if ($pdo !== null) {
        return $pdo;
    }

    $config = require __DIR__ . '/config.php';
    $dsn = "mysql:host={$config['host']};dbname={$config['db']};charset=utf8mb4";

    $pdo = new PDO($dsn, $config['user'], $config['pass'], [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,  // errores como excepciones
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,        // filas como arreglos asociativos
        PDO::ATTR_EMULATE_PREPARES   => false,                   // consultas preparadas reales + enteros reales
    ]);

    return $pdo;
}

// true: usar las vistas, procedimientos y triggers de la base (XAMPP).
// false: el hosting no deja crearlos (InfinityFree, error #1142) y los modelos usan la misma logica en PHP.
// Se cambia en config.php con 'objetos_bd' => false
function objetosBd(): bool
{
    static $usar = null;
    if ($usar === null) {
        $config = require __DIR__ . '/config.php';
        $usar = ($config['objetos_bd'] ?? true) !== false;
    }
    return $usar;
}

// el mismo error que lanza SIGNAL SQLSTATE '45000' en los procedimientos,
// asi los controladores lo responden igual (422 con el mensaje)
class ErrorRegla extends PDOException
{
    public function __construct(string $mensaje)
    {
        parent::__construct($mensaje);
        $this->code = '45000';
        $this->errorInfo = ['45000', 1644, $mensaje];
    }
}

function errorRegla(string $mensaje): PDOException
{
    return new ErrorRegla($mensaje);
}
